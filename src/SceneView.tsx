"use client";

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  FLOOR_T, LED_GAP, LID_T, STAND_R, WALL_T, boxSize, cylinderDimensions, fasteners, jointType, mountBottomZ, mountHeight, magnetSpec, standStart, stripCircuitSpec, wireHoleRadius, type Side,
} from './lib/lampTypes';
import { boxFrame, panelMatrix } from './lib/frames';
import { lightTipHeight, lithoRange, perimeterEmitters, pointLedSources, stripLayout } from './lib/litho';
import type { LampDesign } from './lib/wallGenerator';
import type { LightSettings } from './types';

interface SceneParts {
  base: THREE.Mesh;
  lid: THREE.Mesh;
  stand: THREE.Mesh;
  mountMeshes: { mesh: THREE.Mesh; id: string; explode: number; baseZ: number }[];
  cubePads: THREE.Mesh[];
  panels: { mesh: THREE.Mesh; side: Side }[];
  panelMagnets: { mesh: THREE.Mesh; side: Side; basePos: THREE.Vector3 }[];
  bulb: THREE.Mesh;
  glow: THREE.Sprite;
  extras: THREE.Object3D[];
  litho: THREE.Mesh | null;
  battery: THREE.Mesh | null;
  carrier: THREE.Mesh | null;
  lithoEmitters: { mesh: THREE.Mesh; baseZ: number; moveWithCarrier: boolean }[];
  lithoEmitterMat: THREE.MeshBasicMaterial | null;
  lithoMaterial: THREE.MeshStandardMaterial | null;
  lithoTexture: THREE.CanvasTexture | null;
  wiring: THREE.Mesh[];
  wireClips: THREE.Mesh[];
  stripMesh: THREE.Mesh | null;
  colorPlates: { mesh: THREE.Mesh; baseZ: number }[];
  cornerMeshes: { mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number; dirX: number; dirY: number }[];
}

interface SceneObjects {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  group: THREE.Group;
  wall: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  grid: THREE.GridHelper;
  parts: SceneParts | null;
  invalidate: () => void;
  animated: { current: boolean };
}

const WALL_VERTEX = /* glsl */ `
varying vec2 vPos;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vPos = world.xy;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

/**
 * Point light on a wall: inverse-square-like falloff, shadow coverage from the projected
 * lamp walls, and a penumbra that grows with distance exactly like a real LED of size d:
 * width = d · (k − 1), where k is how far the wall point is relative to the lamp outline.
 */
const WALL_FRAGMENT = /* glsl */ `
uniform sampler2D shadowMap;
uniform float hasShadow;
uniform float wallSize;
uniform float lightHeight;
uniform vec2 footprint;
uniform float roundShape;
uniform float ledSize;
uniform vec3 lightColor;
uniform float intensity;
uniform float ambient;
uniform vec3 wallColor;
uniform vec3 stripColor;
uniform float stripIntensity;
uniform float stripZ;
uniform vec2 stripHalf;
uniform float stripWidth;
uniform float largeShadow;
uniform float shadowWidth;
varying vec2 vPos;

float coverageAt(vec2 uv) {
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
  return texture2D(shadowMap, uv).a;
}

/** Linear colour → sRGB for the final framebuffer write (the material is not tone mapped). */
vec3 toSrgb(vec3 c) {
  c = clamp(c, vec3(0.0), vec3(1.0));
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
}

/** ACES filmic curve (Narkowicz fit). */
vec3 aces(vec3 x) {
  x = max(x, vec3(0.0));
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec2 p = vPos;
  float h = max(8.0, lightHeight);
  float beamH = largeShadow > 0.5 ? max(h, shadowWidth * 0.34) : h;
  float r2 = dot(p, p) + beamH * beamH;
  float cosIncidence = beamH / sqrt(r2);
  float k = roundShape > 0.5 ? length(p) / footprint.x : max(abs(p.x) / footprint.x, abs(p.y) / footprint.y);

  float shadow = 0.0;
  if (hasShadow > 0.5 && k > 1.0) {
    vec2 uv = p / wallSize + 0.5;
    // Penumbra width follows the physical source diameter and the projection distance.
    float radius = 0.5 * ledSize * (k - 1.0) / wallSize;
    for (int i = 0; i < 16; i++) {
      float fi = float(i);
      float r = sqrt((fi + 0.5) / 16.0) * radius;
      float a = fi * 2.39996;
      shadow += coverageAt(uv + vec2(cos(a), sin(a)) * r);
    }
    shadow /= 16.0;
  }

  // Main LED: inverse-square irradiance with wide-beam adaptation in Large Shadow mode.
  float beamGain = largeShadow > 0.5 ? 1.18 : 1.0;
  vec3 light = lightColor * intensity * beamGain * (beamH * beamH) * pow(cosIncidence, largeShadow > 0.5 ? 0.55 : 1.0) / r2 * (1.0 - shadow * 0.97);

  // Separate bottom strip loop: 16 emitters around the inner contour, light escapes outward.
  vec3 strip = vec3(0.0);
  if (stripIntensity > 0.001) {
    float stripScale = largeShadow > 0.5 ? max(1.0, beamH / h) : 1.0;
    float soft = stripWidth * stripWidth + 120.0 * stripScale;
    for (int i = 0; i < 16; i++) {
      float a = (float(i) + 0.5) / 16.0 * 6.28318530718;
      vec2 q = vec2(cos(a) * stripHalf.x, sin(a) * stripHalf.y);
      vec2 outward = normalize(vec2(cos(a) / max(stripHalf.x, 1.0), sin(a) / max(stripHalf.y, 1.0)));
      vec2 d = p - q;
      float horizontal = sqrt(dot(d, d));
      float rr = dot(d, d) + (stripZ * stripScale) * (stripZ * stripScale);
      float cosEmit = clamp(dot(d, outward) / (horizontal + 0.0001), 0.0, 1.0);
      float cosInc = (stripZ * stripScale) / sqrt(rr);
      strip += stripColor * cosEmit * cosInc / (rr + soft);
    }
    strip *= stripIntensity * (1600.0 / 16.0) * 4.2 * stripScale * smoothstep(1.0, 1.55, k);
  }

  // A small diffuse inter-reflection term keeps the wall readable away from the hot spot.
  float bounce = 0.055 * (1.0 - 0.55 * smoothstep(0.0, 2.4, k));
  vec3 irradiance = vec3(ambient * ambient + bounce) + light + strip;
  // Lambertian wall: outgoing radiance = albedo/π × irradiance; exposure compensates the 1/π.
  vec3 reflected = wallColor * irradiance * 0.92;
  vec3 mapped = aces(reflected * 3.4);
  gl_FragColor = vec4(toSrgb(mapped), 1.0);
}`;

function makeGlow(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(64, 64, 2, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.2, 'rgba(255,255,255,.45)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const SIDE_NORMAL: Record<Side, [number, number]> = { top: [0, 1], bottom: [0, -1], right: [1, 0], left: [-1, 0], tube: [0, 0] };

/** Light colour and intensity at time t, including the animated effects. */
export function lightState(light: LightSettings, time: number) {
  const color = new THREE.Color(light.color);
  let intensity = light.brightness / 100;
  if (light.effect === 'candle') intensity *= 0.82 + 0.1 * Math.sin(time * 7.3) + 0.06 * Math.sin(time * 13.1 + 1.3) + 0.03 * Math.sin(time * 23.7);
  if (light.effect === 'pulse') intensity *= 0.5 + 0.5 * (0.5 + 0.5 * Math.sin(time * 1.6));
  if (light.effect === 'rainbow') color.setHSL((time * 0.06) % 1, 0.9, 0.62);
  return { color, intensity };
}

function disposeParts(group: THREE.Group, parts: SceneParts | null) {
  if (!parts) return;
  parts.lithoTexture?.dispose();
  const disposedMats = new Set<THREE.Material>();
  const disposedGeos = new Set<THREE.BufferGeometry>();
  for (const object of [...group.children]) {
    group.remove(object);
    if (object instanceof THREE.Mesh) {
      const mat = object.material as THREE.Material;
      if (!disposedMats.has(mat)) { mat.dispose(); disposedMats.add(mat); }
      if (object.userData.owned && !disposedGeos.has(object.geometry)) {
        object.geometry.dispose();
        disposedGeos.add(object.geometry);
      }
    }
    if (object instanceof THREE.Sprite) {
      object.material.map?.dispose();
      object.material.dispose();
    }
  }
}

/** Build a non-printable, dimensionally placed routing overlay for the wiring configurator. */
function buildWiringOverlay(s: LampDesign['settings']): { wiring: THREE.Mesh[]; wireClips: THREE.Mesh[] } {
  const box = boxSize(s);
  const ax = s.shape === 'round' ? s.diameter / 2 : s.baseWidth / 2;
  const ay = s.shape === 'round' ? s.diameter / 2 : s.baseLength / 2;
  const offset = s.wireExit === 'bottom' ? { x: 1, y: 0 } : { x: 0, y: 1 };
  const wiring: THREE.Mesh[] = [];
  const wireClips: THREE.Mesh[] = [];
  const materials = [
    new THREE.MeshBasicMaterial({ color: '#fa6551', depthTest: false, transparent: true, opacity: 0.98 }),
    new THREE.MeshBasicMaterial({ color: '#59a6ff', depthTest: false, transparent: true, opacity: 0.98 }),
  ];
  const radius = Math.max(0.42, Math.min(0.65, s.wireHole * 0.2));
  const mountBottom = mountBottomZ(s);
  for (let i = 0; i < 2; i++) {
    const sign = i === 0 ? -1 : 1;
    const dx = offset.x * sign * 1.15, dy = offset.y * sign * 1.15;
    const route: THREE.Vector3[] = [];
    const add = (x: number, y: number, z: number) => route.push(new THREE.Vector3(x + dx, y + dy, z));
    if (s.wireExit === 'bottom') {
      add(0, -ay - 7, 2.4); add(0, -ay + 3, 2.6);
    } else if (s.wireExit === 'left') {
      add(-ax - 7, 0, 2.4); add(-ax + 3, 0, 2.6);
    } else {
      add(ax + 7, 0, 2.4); add(ax - 3, 0, 2.6);
    }

    if (s.wireRoute === 'wall') {
      // Concealed raceway follows the inside perimeter before reaching the post.
      if (s.shape === 'round') {
        const startAngle = s.wireExit === 'bottom' ? -Math.PI / 2 : s.wireExit === 'right' ? 0 : Math.PI;
        const radius = box.r * 0.78;
        for (let step = 0; step <= 5; step++) {
          const a = startAngle + (Math.PI * step) / 5;
          add(Math.cos(a) * radius, Math.sin(a) * radius, FLOOR_T + 0.55);
        }
      } else if (s.wireExit === 'bottom') {
        add(-box.ax + 3, -box.ay + 3, FLOOR_T + 0.55);
        add(-box.ax + 3, box.ay - 3, FLOOR_T + 0.55);
        add(0, box.ay - 3, FLOOR_T + 0.55);
      } else if (s.wireExit === 'left') {
        add(-box.ax + 3, box.ay - 3, FLOOR_T + 0.55);
        add(box.ax - 3, box.ay - 3, FLOOR_T + 0.55);
        add(box.ax - 3, 0, FLOOR_T + 0.55);
      } else {
        add(box.ax - 3, box.ay - 3, FLOOR_T + 0.55);
        add(-box.ax + 3, box.ay - 3, FLOOR_T + 0.55);
        add(-box.ax + 3, 0, FLOOR_T + 0.55);
      }
    } else {
      add(0, 0, FLOOR_T + 0.55);
    }

    if (s.wireRoute === 'clips') {
      const cableX = sign * (STAND_R + 0.72);
      add(0, 0, s.baseHeight - 1);
      add(cableX, -0.15, s.baseHeight + 1);
      add(cableX, -0.15, mountBottom - 2.2);
      add(cableX * 0.72, -0.1, mountBottom + 0.7);
    } else if (s.wireRoute === 'side') {
      const cableX = sign * (STAND_R + 0.72);
      add(0, 0, s.baseHeight - 1);
      add(0, 0, s.baseHeight + 1);
      add(cableX, 0, s.baseHeight + 3);
      add(cableX, 0, mountBottom - 2);
      add(sign * (s.lightMount === 'cylinder' ? s.cylinderDiameter : s.lightMount === 'clip' ? s.clipWidth : 12) * 0.38, 0, s.lightHeight);
    } else {
      const cableX = sign * Math.min(0.42, wireHoleRadius(s) * 0.38);
      add(cableX, 0, s.baseHeight - 1);
      add(cableX, 0, mountBottom - 1.5);
      add(cableX * 1.5, 0, s.lightHeight - mountHeight(s) * 0.2);
    }
    const curve = new THREE.CatmullRomCurve3(route);
    const geometry = new THREE.TubeGeometry(curve, 72, radius, 7, false);
    const mesh = new THREE.Mesh(geometry, materials[i]);
    mesh.renderOrder = 80;
    mesh.userData.owned = true;
    mesh.visible = false;
    wiring.push(mesh);
  }

  if (s.stripCircuit) {
    // Second parallel circuit branch: feeds the bottom LED strip on its inner shelf.
    const spec = stripCircuitSpec(s);
    const stripZ = (spec.z0 + spec.z1) / 2;
    const targetX = s.shape === 'round' ? (box.r - WALL_T - 0.5) * 0.7 : box.ax - WALL_T - 0.5;
    const targetY = s.shape === 'round' ? -(box.r - WALL_T - 0.5) * 0.7 : -box.ay + WALL_T + 2;
    for (let i = 0; i < 2; i++) {
      const sign = i === 0 ? -1 : 1;
      const dx = offset.x * sign * 1.15, dy = offset.y * sign * 1.15;
      const entry = s.wireExit === 'bottom' ? [dx, -ay + 4 + dy, 2.7]
        : s.wireExit === 'left' ? [-ax + 4 + dx, dy, 2.7]
          : [ax - 4 + dx, dy, 2.7];
      const junction = s.wireExit === 'bottom' ? [dx, -ay + 12 + dy, FLOOR_T + 0.65]
        : s.wireExit === 'left' ? [-ax + 12 + dx, dy, FLOOR_T + 0.65]
          : [ax - 12 + dx, dy, FLOOR_T + 0.65];
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(entry[0], entry[1], entry[2]),
        new THREE.Vector3(junction[0], junction[1], junction[2]),
        new THREE.Vector3(targetX * 0.55 + dx * 0.5, targetY * 0.65 + dy * 0.5, FLOOR_T + 0.75),
        new THREE.Vector3(targetX, targetY + sign * 0.8, stripZ),
      ]);
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, radius * 0.85, 6, false), materials[i]);
      mesh.renderOrder = 80;
      mesh.userData.owned = true;
      mesh.visible = false;
      wiring.push(mesh);
    }
  }

  if (s.wireRoute === 'clips') {
    const material = new THREE.MeshBasicMaterial({ color: '#e2bd83', depthTest: false, transparent: true, opacity: 0.94 });
    const ringRadius = STAND_R + 1.05;
    for (let z = s.baseHeight + 5; z < mountBottom - 4; z += 13) {
      const geometry = new THREE.TorusGeometry(ringRadius, 0.34, 6, 28);
      const ring = new THREE.Mesh(geometry, material);
      ring.position.set(0, -0.15, z);
      ring.renderOrder = 81;
      ring.userData.owned = true;
      ring.visible = false;
      wireClips.push(ring);
    }
  }
  return { wiring, wireClips };
}

function frame(objects: SceneObjects, design: LampDesign, view: string) {
  const { camera, controls, renderer } = objects;
  const s = design.settings;
  const aspect = Math.max(0.3, renderer.domElement.clientWidth / Math.max(renderer.domElement.clientHeight, 1));
  const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  if (view === 'model') {
    const footprint = s.shape === 'round' ? s.diameter : Math.max(s.baseWidth, s.baseLength);
    const topH = s.lightHeight + mountHeight(s) * 0.6;
    const span = Math.max(footprint, topH * 1.2);
    const distance = Math.max(span / (2 * tangent), span / (2 * tangent * aspect)) * 1.78;
    controls.target.set(0, 0, s.panelHeight * 0.42);
    camera.position.set(distance * 0.62, -distance * 0.58, distance * 1.02);
  } else {
    const distance = Math.max(design.wallSize / (2 * tangent), design.wallSize / (2 * tangent * aspect)) * (s.largeShadow ? 0.91 : 0.99);
    controls.target.set(0, 0, 0);
    camera.position.set(0, 0, distance);
  }
  camera.near = 0.5;
  camera.far = 20000;
  camera.updateProjectionMatrix();
  controls.update();
  objects.invalidate();
}

/** Zooms camera directly onto a fastener so the user can clearly inspect the 3D joint. */
function focusJoint(objects: SceneObjects, design: LampDesign, exploded: boolean) {
  const s = design.settings;
  const list = fasteners(s);
  const { camera, controls } = objects;
  if (!list.length) {
    const box = boxSize(s);
    const r = s.shape === 'round' ? box.r : box.ax;
    controls.target.set(r, -20, s.baseHeight * 0.5);
    camera.position.set(r + 65, -75, s.baseHeight + 45);
  } else {
    const rightList = list.filter(f => f.spec.side === 'right').sort((a, b) => a.along - b.along);
    const pick = rightList[0] ?? list[0];
    const mat = boxFrame(pick.spec, pick.along, s);
    const normal = new THREE.Vector3(0, 0, 1).transformDirection(mat).normalize();
    const tangent = new THREE.Vector3(1, 0, 0).transformDirection(mat).normalize();
    const gapOffset = exploded ? (pick.spec.periodic ? 8 : 16) : 2;
    const target = new THREE.Vector3(0, s.baseHeight * 0.5, gapOffset).applyMatrix4(mat);
    if (exploded && pick.spec.periodic) target.z += 20;
    const camPos = pick.spec.periodic
      ? target.clone().addScaledVector(normal, 92).addScaledVector(tangent, -55).add(new THREE.Vector3(0, 0, 36))
      : target.clone().addScaledVector(normal, 12).addScaledVector(tangent, -108).add(new THREE.Vector3(0, 0, 34));
    controls.target.copy(target);
    camera.position.copy(camPos);
  }
  camera.updateProjectionMatrix();
  controls.update();
  objects.invalidate();
}

export default function SceneView({ design, view, resetKey, focusJointKey = 0, light, exploded, showWiring = false }: {
  design: LampDesign | null; view: string; resetKey: number; focusJointKey?: number; light: LightSettings; exploded: boolean; showWiring?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const objectsRef = useRef<SceneObjects | null>(null);
  const lightRef = useRef(light);
  lightRef.current = light;
  const framedRef = useRef<{ view: string; shape: string; resetKey: number } | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true }); }
    catch { setUnavailable(true); return; }
    setUnavailable(false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#141613');
    const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 20000);
    camera.up.set(0, 1, 0);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.09;
    controls.minDistance = 28;
    controls.maxDistance = 9000;
    scene.add(new THREE.HemisphereLight(0xfff4e6, 0x3a3f3a, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 1.85);
    key.position.set(-280, 240, 620);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xd9e4f5, 0.7);
    rim.position.set(320, -280, 200);
    scene.add(rim);

    const wall = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: {
        shadowMap: { value: null }, hasShadow: { value: 0 }, wallSize: { value: 1000 }, lightHeight: { value: 90 },
        footprint: { value: new THREE.Vector2(59, 74) }, roundShape: { value: 0 }, ledSize: { value: 1 },
        lightColor: { value: new THREE.Color('#ffb46b').convertSRGBToLinear() }, intensity: { value: 1 }, ambient: { value: 0.08 },
        wallColor: { value: new THREE.Color('#f2eee6').convertSRGBToLinear() },
        stripColor: { value: new THREE.Color('#ffb46b').convertSRGBToLinear() }, stripIntensity: { value: 0 },
        stripZ: { value: 5 }, stripHalf: { value: new THREE.Vector2(50, 60) }, stripWidth: { value: 8 },
        largeShadow: { value: 0 }, shadowWidth: { value: 600 },
      },
      vertexShader: WALL_VERTEX, fragmentShader: WALL_FRAGMENT, side: THREE.DoubleSide, toneMapped: false,
    }));
    wall.position.z = -0.3;
    scene.add(wall);
    const group = new THREE.Group();
    scene.add(group);
    const grid = new THREE.GridHelper(700, 28, '#59605a', '#3a413b');
    grid.rotation.x = Math.PI / 2;
    grid.position.z = -1;
    grid.visible = false;
    scene.add(grid);

    let needsRender = true;
    const animated = { current: false };
    const invalidate = () => { needsRender = true; };
    controls.addEventListener('change', invalidate);
    const objects: SceneObjects = { scene, renderer, camera, controls, group, wall, grid, parts: null, invalidate, animated };
    objectsRef.current = objects;

    const resize = () => {
      if (!container.clientWidth || !container.clientHeight) return;
      renderer.setSize(container.clientWidth, container.clientHeight);
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      invalidate();
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    let frameId = 0;
    const clock = new THREE.Clock();
    const render = () => {
      controls.update();
      if (animated.current || needsRender) {
        const state = lightState(lightRef.current, clock.getElapsedTime());
        const uniforms = wall.material.uniforms;
        uniforms.lightColor.value.copy(state.color);
        uniforms.intensity.value = state.intensity;
        if (objects.parts) {
          const tipColor = state.color.clone().lerp(new THREE.Color('#ffffff'), 0.55);
          (objects.parts.bulb.material as THREE.MeshBasicMaterial).color.copy(tipColor);
          objects.parts.glow.material.color.copy(state.color);
          const baseOpacity = Math.min(1, 0.35 + state.intensity * 0.65);
          objects.parts.glow.material.opacity = objects.parts.cubePads.length ? baseOpacity * 0.48 : baseOpacity;
          if (objects.parts.lithoEmitterMat) {
            objects.parts.lithoEmitterMat.color.copy(tipColor);
          }
          const litho = objects.parts.lithoMaterial;
          if (litho) {
            litho.emissive.copy(state.color);
            litho.emissiveIntensity = Math.min(2.4, state.intensity * 1.35);
          }
        }
        renderer.render(scene, camera);
        needsRender = false;
      }
      frameId = requestAnimationFrame(render);
    };
    render();

    return () => {
      cancelAnimationFrame(frameId);
      observer.disconnect();
      controls.removeEventListener('change', invalidate);
      controls.dispose();
      disposeParts(group, objects.parts);
      wall.material.uniforms.shadowMap.value?.dispose();
      wall.geometry.dispose();
      wall.material.dispose();
      grid.geometry.dispose();
      (Array.isArray(grid.material) ? grid.material : [grid.material]).forEach(material => material.dispose());
      renderer.dispose();
      renderer.domElement.remove();
      objectsRef.current = null;
    };
  }, []);

  // Rebuild meshes when the design changes.
  useEffect(() => {
    const objects = objectsRef.current;
    if (!objects) return;
    disposeParts(objects.group, objects.parts);
    objects.parts = null;
    const uniforms = objects.wall.material.uniforms;
    if (!design) { uniforms.hasShadow.value = 0; objects.invalidate(); return; }
    const s = design.settings;

    objects.wall.scale.set(design.wallSize * 2.4, design.wallSize * 2.4, 1);
    uniforms.shadowMap.value?.dispose();
    const texture = new THREE.CanvasTexture(design.shadowCanvas);
    texture.anisotropy = objects.renderer.capabilities.getMaxAnisotropy();
    uniforms.shadowMap.value = texture;
    uniforms.hasShadow.value = 1;
    uniforms.wallSize.value = design.wallSize;
    uniforms.lightHeight.value = s.lightHeight;
    uniforms.roundShape.value = s.shape === 'round' ? 1 : 0;
    uniforms.footprint.value.set(s.shape === 'round' ? s.diameter / 2 : s.baseWidth / 2, s.shape === 'round' ? s.diameter / 2 : s.baseLength / 2);

    const material = (color: string) => new THREE.MeshStandardMaterial({ color, roughness: 0.68, metalness: 0.08, side: THREE.DoubleSide });
    const base = new THREE.Mesh(design.base, material('#4d473d'));
    const lid = new THREE.Mesh(design.lid, material(design.litho ? '#e9e3d5' : '#b5a387'));
    lid.rotation.x = Math.PI;
    const stand = new THREE.Mesh(design.stand, material('#6a5f4b'));
    const panels = design.panels.map(panel => {
      const mesh = new THREE.Mesh(panel.geometry, material('#26272a'));
      mesh.matrixAutoUpdate = false;
      return { mesh, side: panel.side };
    });

    // Visual magnet discs seated in both box and panel pockets (3D preview only, not in STL).
    const panelMagnets: { mesh: THREE.Mesh; side: Side; basePos: THREE.Vector3 }[] = [];
    if (jointType(s) === 'magnet') {
      const m = magnetSpec(s);
      const discGeo = new THREE.CylinderGeometry(m.d / 2, m.d / 2, m.t, 24);
      discGeo.rotateX(Math.PI / 2);
      const boxMagMat = new THREE.MeshStandardMaterial({ color: '#d8dee4', emissive: '#30363d', metalness: 0.35, roughness: 0.28 });
      const panelMagMat = new THREE.MeshStandardMaterial({ color: '#b4cde6', emissive: '#223344', metalness: 0.35, roughness: 0.28 });
      for (const f of fasteners(s)) {
        const frameMat = boxFrame(f.spec, f.along, s);
        const normal = new THREE.Vector3(0, 0, 1).transformDirection(frameMat).normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);

        const bDisc = new THREE.Mesh(discGeo, boxMagMat);
        bDisc.position.copy(new THREE.Vector3(0, f.z, -m.t / 2 - 0.05).applyMatrix4(frameMat));
        bDisc.quaternion.copy(quat);
        bDisc.userData.owned = true;
        objects.group.add(bDisc);

        const pDisc = new THREE.Mesh(discGeo, panelMagMat);
        const pPos = new THREE.Vector3(0, f.z, s.clearance + m.t / 2 + 0.05).applyMatrix4(frameMat);
        pDisc.position.copy(pPos);
        pDisc.quaternion.copy(quat);
        pDisc.userData.owned = true;
        objects.group.add(pDisc);
        panelMagnets.push({ mesh: pDisc, side: f.spec.side, basePos: pPos });
      }
    }

    const bulbMat = new THREE.MeshBasicMaterial({ color: '#fff3d0' });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(1.8, 16, 16), bulbMat);
    bulb.userData.owned = true;
    bulb.visible = s.lightMount === 'swivel';
    const mountMeshes = design.mountParts.map(part => {
      const mat = part.material === 'diffuser'
        ? new THREE.MeshStandardMaterial({ color: '#f2e5c9', transparent: true, opacity: 0.38, roughness: 0.28, metalness: 0, side: THREE.DoubleSide, depthWrite: false })
        : part.material === 'pin'
          ? new THREE.MeshStandardMaterial({ color: '#b6bec2', roughness: 0.3, metalness: 0.55 })
          : material('#c8b798');
      const mesh = new THREE.Mesh(part.geometry, mat);
      mesh.position.z = part.z;
      if (part.rotation) mesh.rotation.set(...part.rotation);
      return { mesh, id: part.id, explode: part.explode, baseZ: part.z };
    });
    // Separate bottom LED-strip circuit: a visible ribbon on its printed shelf.
    let stripMesh: THREE.Mesh | null = null;
    if (s.stripCircuit) {
      const spec = stripCircuitSpec(s);
      const box = boxSize(s);
      const inset = WALL_T + 0.2;
      const shape = new THREE.Shape();
      if (s.shape === 'round') {
        const outer = Math.max(6, box.r - inset);
        shape.absarc(0, 0, outer, 0, Math.PI * 2, false);
        shape.holes.push(new THREE.Path().absarc(0, 0, outer - 0.9, 0, Math.PI * 2, true));
      } else {
        const ox = Math.max(6, box.ax - inset), oy = Math.max(6, box.ay - inset);
        shape.moveTo(-ox, -oy); shape.lineTo(ox, -oy); shape.lineTo(ox, oy); shape.lineTo(-ox, oy); shape.closePath();
        const hole = new THREE.Path();
        const ix = Math.max(5, ox - 0.9), iy = Math.max(5, oy - 0.9);
        hole.moveTo(-ix, -iy); hole.lineTo(ix, -iy); hole.lineTo(ix, iy); hole.lineTo(-ix, iy); hole.closePath();
        shape.holes.push(hole);
      }
      const geometry = new THREE.ExtrudeGeometry(shape, { depth: spec.width, bevelEnabled: false, curveSegments: 96 });
      geometry.translate(0, 0, spec.z0);
      const stripMaterial = new THREE.MeshStandardMaterial({
        color: new THREE.Color(s.stripColor).convertSRGBToLinear(), emissive: new THREE.Color(s.stripColor).convertSRGBToLinear(),
        emissiveIntensity: 0.85, roughness: 0.45, metalness: 0.08, side: THREE.DoubleSide,
      });
      stripMesh = new THREE.Mesh(geometry, stripMaterial);
      stripMesh.userData.owned = true;
    }
    // Colour lithophane: three translucent filter plates stacked under the lid.
    const colorPlates = design.colorPlates.map(plate => {
      const material = new THREE.MeshStandardMaterial({
        color: new THREE.Color(plate.hex).convertSRGBToLinear(), emissive: new THREE.Color(plate.hex).convertSRGBToLinear(),
        emissiveIntensity: 0.12, transparent: true, opacity: 0.5, roughness: 0.3, metalness: 0, side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(plate.geometry, material);
      const baseZ = s.baseHeight - lithoRange(s).maxT - 0.25 + plate.z;
      mesh.position.z = baseZ;
      return { mesh, baseZ };
    });
    const cubePads: THREE.Mesh[] = [];
    if (s.lightMount === 'cylinder') {
      const cyl = cylinderDimensions(s);
      const half = Math.max(1.8, cyl.diameter / 2 - cyl.diffuserWall - 0.8);
      const padW = Math.min(3.8, Math.max(1.8, half * 0.85));
      const padH = Math.min(7, Math.max(3, cyl.sleeveHeight * 0.55));
      const padGeo = new THREE.BoxGeometry(padW, 0.7, padH);
      for (let i = 0; i < 4; i++) {
        const angle = i * Math.PI / 2;
        const pad = new THREE.Mesh(padGeo, bulbMat);
        pad.position.set(Math.cos(angle) * half, Math.sin(angle) * half, s.lightHeight);
        pad.rotation.z = angle + Math.PI / 2;
        pad.userData.owned = true;
        cubePads.push(pad);
      }
    } else if (s.lightMount === 'xSquare') {
      const hs = s.xSquareSize / 2;
      const padW = Math.max(2.4, s.xSquareSize - Math.min(s.xArmWidth / Math.SQRT2, hs * 0.68) * 2 - 1.2);
      const padH = Math.max(3, s.xHeight - 2.6);
      const padGeo = new THREE.BoxGeometry(padW, 0.7, padH);
      const faces: [number, number, number][] = [
        [0, hs + 0.35, 0], [0, -hs - 0.35, 0],
        [hs + 0.35, 0, Math.PI / 2], [-hs - 0.35, 0, Math.PI / 2],
      ];
      for (const [fx, fy, rot] of faces) {
        const pad = new THREE.Mesh(padGeo, bulbMat);
        pad.position.set(fx, fy, s.lightHeight);
        pad.rotation.z = rot;
        pad.userData.owned = true;
        cubePads.push(pad);
      }
    } else if (s.lightMount === 'clip') {
      const pad = new THREE.Mesh(new THREE.BoxGeometry(s.clipWidth - 2, 0.7, 6), bulbMat);
      pad.position.set(0, 0, s.lightHeight); pad.userData.owned = true; cubePads.push(pad);
    }
    // Render 4 corner clips / M2 internal brackets on rectangular lamps.
    const cornerMeshes: { mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number; dirX: number; dirY: number }[] = [];
    if (s.shape === 'rect' && design.cornerParts.length > 0) {
      const cornerMat = material('#9ab09e');
      const cp = design.cornerParts[0];
      const hw = s.baseWidth / 2, hl = s.baseLength / 2;
      const bracketH = Math.max(10, Math.min(s.cornerJointHeight, s.panelHeight - s.baseHeight - 1 > 10 ? s.cornerJointHeight : 14));
      const baseZ = s.wallCornerJoint === 'screw'
        ? Math.max(s.baseHeight + 1.0, s.panelHeight - bracketH)
        : Math.max(2, s.baseHeight - 2);
      const corners: [number, number, number][] = [
        [hw, hl, 0], [-hw, hl, Math.PI / 2], [-hw, -hl, Math.PI], [hw, -hl, -Math.PI / 2],
      ];
      for (const [cx, cy, rot] of corners) {
        const mesh = new THREE.Mesh(cp.geometry, cornerMat);
        mesh.rotation.z = rot;
        const inset = s.wallCornerJoint === 'screw' ? s.thickness + 0.05 : 0;
        const bx = cx - Math.sign(cx) * inset;
        const by = cy - Math.sign(cy) * inset;
        mesh.position.set(bx, by, baseZ);
        cornerMeshes.push({ mesh, baseX: bx, baseY: by, baseZ, dirX: Math.sign(cx), dirY: Math.sign(cy) });
      }
    }
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlow(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    const glowSize = s.lightMount === 'cylinder'
      ? Math.max(36, s.cylinderDiameter * 2.5)
      : s.lightMount === 'xSquare'
        ? Math.max(34, s.xSquareSize * 2.4)
        : 32;
    glow.scale.set(glowSize, glowSize, 1);
    const extras: THREE.Object3D[] = [];
    const wiringOverlay = buildWiringOverlay(s);
    for (const mesh of [...wiringOverlay.wiring, ...wiringOverlay.wireClips]) mesh.visible = showWiring;

    let lithoMaterial: THREE.MeshStandardMaterial | null = null;
    let lithoTexture: THREE.CanvasTexture | null = null;
    let litho: THREE.Mesh | null = null;
    if (design.litho) {
      // Smooth normals across the relief with sharp creases along the rim & bore.
      const geometry = toCreasedNormals(design.litho.clone(), Math.PI / 4);
      const area = design.lithoArea;
      if (area) {
        const position = geometry.getAttribute('position');
        const uv = new Float32Array(position.count * 2);
        for (let i = 0; i < position.count; i++) {
          uv[i * 2] = position.getX(i) / (2 * area.x) + 0.5;
          uv[i * 2 + 1] = position.getY(i) / (2 * area.y) + 0.5;
        }
        geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      }
      const lithoSurface = design.lithoColorCanvas ?? design.lithoCanvas;
      if (lithoSurface) {
        lithoTexture = new THREE.CanvasTexture(lithoSurface);
        lithoTexture.colorSpace = THREE.SRGBColorSpace;
        lithoTexture.anisotropy = objects.renderer.capabilities.getMaxAnisotropy();
      }
      lithoMaterial = new THREE.MeshStandardMaterial({
        color: s.lithoSide === 'outer' ? '#686259' : '#433f39',
        roughness: s.lithoSide === 'outer' ? 0.58 : 0.72,
        metalness: 0,
        side: THREE.DoubleSide,
        emissive: design.lithoColorCanvas ? new THREE.Color('#ffffff') : new THREE.Color('#ffb46b'),
        emissiveMap: lithoTexture ?? undefined,
        emissiveIntensity: design.lithoColorCanvas ? 1.35 : 1,
      });
      litho = new THREE.Mesh(geometry, lithoMaterial);
      litho.userData.owned = true;
    }

    const battery = design.battery ? new THREE.Mesh(design.battery, material('#8d7c60')) : null;
    const carrier = design.carrier ? new THREE.Mesh(design.carrier, material('#d8d2c2')) : null;
    const lithoEmitters: { mesh: THREE.Mesh; baseZ: number; moveWithCarrier: boolean }[] = [];
    let lithoEmitterMat: THREE.MeshBasicMaterial | null = null;

    if (design.litho) {
      lithoEmitterMat = new THREE.MeshBasicMaterial({ color: '#fff3d0' });
      if (s.lithoLight === 'strip') {
        // Flexible LED strip ribbon glued around the inside contour (perimeter) of the box.
        const layout = stripLayout(s);
        const stripH = layout.top - layout.bottom;
        const pcbMat = new THREE.MeshStandardMaterial({ color: '#e8e2d0', roughness: 0.55, metalness: 0.1 });
        if (layout.round) {
          const rOuter = layout.ir - 0.15;
          const ringShape = new THREE.Shape();
          ringShape.absarc(0, 0, rOuter, 0, Math.PI * 2, false);
          ringShape.holes.push(new THREE.Path().absarc(0, 0, rOuter - 0.7, 0, Math.PI * 2, true));
          const pcbGeo = new THREE.ExtrudeGeometry(ringShape, { depth: stripH, bevelEnabled: false, curveSegments: 96 });
          const pcb = new THREE.Mesh(pcbGeo, pcbMat);
          pcb.position.z = layout.bottom;
          pcb.userData.owned = true;
          objects.group.add(pcb);
          if (s.lithoStripDensity === 'cob') {
            const cobShape = new THREE.Shape();
            cobShape.absarc(0, 0, rOuter - 0.65, 0, Math.PI * 2, false);
            cobShape.holes.push(new THREE.Path().absarc(0, 0, rOuter - 1.35, 0, Math.PI * 2, true));
            const cobGeo = new THREE.ExtrudeGeometry(cobShape, { depth: Math.min(3.2, stripH * 0.5), bevelEnabled: false, curveSegments: 96 });
            const cob = new THREE.Mesh(cobGeo, lithoEmitterMat);
            const z0 = layout.centerZ - Math.min(3.2, stripH * 0.5) / 2;
            cob.position.z = z0;
            cob.userData.owned = true;
            objects.group.add(cob);
            lithoEmitters.push({ mesh: cob, baseZ: z0, moveWithCarrier: false });
          }
        } else {
          const box = boxSize(s);
          const ix = box.ax - WALL_T - 0.15;
          const iy = box.ay - WALL_T - 0.15;
          const ribbonShape = new THREE.Shape();
          ribbonShape.moveTo(-ix, -iy); ribbonShape.lineTo(ix, -iy); ribbonShape.lineTo(ix, iy); ribbonShape.lineTo(-ix, iy); ribbonShape.closePath();
          const inner = new THREE.Path();
          const px = ix - 0.7, py = iy - 0.7;
          inner.moveTo(-px, -py); inner.lineTo(px, -py); inner.lineTo(px, py); inner.lineTo(-px, py); inner.closePath();
          ribbonShape.holes.push(inner);
          const pcbGeo = new THREE.ExtrudeGeometry(ribbonShape, { depth: stripH, bevelEnabled: false });
          const pcb = new THREE.Mesh(pcbGeo, pcbMat);
          pcb.position.z = layout.bottom;
          pcb.userData.owned = true;
          objects.group.add(pcb);
          if (s.lithoStripDensity === 'cob') {
            const cobShape = new THREE.Shape();
            const ox = ix - 0.65, oy = iy - 0.65, cx = ix - 1.35, cy = iy - 1.35;
            cobShape.moveTo(-ox, -oy); cobShape.lineTo(ox, -oy); cobShape.lineTo(ox, oy); cobShape.lineTo(-ox, oy); cobShape.closePath();
            const ch = new THREE.Path();
            ch.moveTo(-cx, -cy); ch.lineTo(cx, -cy); ch.lineTo(cx, cy); ch.lineTo(-cx, cy); ch.closePath();
            cobShape.holes.push(ch);
            const cobH = Math.min(3.2, stripH * 0.5);
            const cobGeo = new THREE.ExtrudeGeometry(cobShape, { depth: cobH, bevelEnabled: false });
            const cob = new THREE.Mesh(cobGeo, lithoEmitterMat);
            const z0 = layout.centerZ - cobH / 2;
            cob.position.z = z0;
            cob.userData.owned = true;
            objects.group.add(cob);
            lithoEmitters.push({ mesh: cob, baseZ: z0, moveWithCarrier: false });
          }
        }
        if (s.lithoStripDensity !== 'cob') {
          const chipGeo = new THREE.BoxGeometry(2.6, 1.0, 2.2);
          for (const em of perimeterEmitters(s)) {
            const chip = new THREE.Mesh(chipGeo, lithoEmitterMat);
            chip.position.set(em.x, em.y, em.z);
            chip.rotation.z = Math.atan2(em.ny, em.nx) - Math.PI / 2;
            chip.userData.owned = true;
            objects.group.add(chip);
            lithoEmitters.push({ mesh: chip, baseZ: em.z, moveWithCarrier: false });
          }
        }
      } else {
        // Individual 5 mm LEDs on the floor carrier plate.
        const tipZ = lightTipHeight(s);
        const domeGeo = new THREE.SphereGeometry(2.3, 14, 14);
        for (const led of pointLedSources(s)) {
          const dot = new THREE.Mesh(domeGeo, lithoEmitterMat);
          dot.position.set(led.x, led.y, tipZ);
          dot.userData.owned = true;
          objects.group.add(dot);
          lithoEmitters.push({ mesh: dot, baseZ: tipZ, moveWithCarrier: true });
        }
      }
    }

    objects.group.add(base, lid, stand, bulb, glow, ...panels.map(entry => entry.mesh), ...extras, ...cubePads, ...wiringOverlay.wiring, ...wiringOverlay.wireClips);
    for (const entry of mountMeshes) objects.group.add(entry.mesh);
    if (litho) objects.group.add(litho);
    if (battery) objects.group.add(battery);
    if (carrier) objects.group.add(carrier);
    if (stripMesh) objects.group.add(stripMesh);
    for (const plate of colorPlates) objects.group.add(plate.mesh);
    for (const cm of cornerMeshes) objects.group.add(cm.mesh);
    objects.parts = { base, lid, stand, mountMeshes, cubePads, panels, panelMagnets, bulb, glow, extras, litho, battery, carrier, lithoEmitters, lithoEmitterMat, lithoMaterial, lithoTexture, wiring: wiringOverlay.wiring, wireClips: wiringOverlay.wireClips, stripMesh, colorPlates, cornerMeshes };
    objects.invalidate();
  }, [design]);

  useEffect(() => {
    const parts = objectsRef.current?.parts;
    if (!parts) return;
    for (const wire of [...parts.wiring, ...parts.wireClips]) wire.visible = showWiring;
    objectsRef.current?.invalidate();
  }, [showWiring, design]);

  // Positions: assembled or exploded.
  useEffect(() => {
    const objects = objectsRef.current;
    if (!objects?.parts || !design) return;
    const s = design.settings;
    const { lid, stand, mountMeshes, cubePads, panels, panelMagnets, bulb, glow, extras, litho, battery, carrier, lithoEmitters, colorPlates, cornerMeshes } = objects.parts;
    const spread = exploded ? 1 : 0;
    const lidLift = spread * (litho || carrier || battery ? 56 : 42);
    lid.position.set(0, 0, s.baseHeight + LID_T + lidLift);
    lid.visible = !litho;
    const standLift = spread * (litho || carrier || battery ? 92 : 76);
    stand.position.set(0, 0, standStart(s) + standLift);
    for (const entry of mountMeshes) entry.mesh.position.z = mountBottomZ(s) + standLift + entry.baseZ + spread * entry.explode;
    const ledZ = s.lightHeight + standLift + (s.lightMount === 'cylinder' ? spread * 18 : s.lightMount === 'swivel' ? spread * 18 : 0);
    for (const pad of cubePads) pad.position.z = ledZ + (pad.userData.zOffset ?? 0);
    const angle = s.swivelAngle * Math.PI / 180;
    bulb.position.set(0, s.lightMount === 'swivel' ? 6 * Math.cos(angle) - 8.5 * Math.sin(angle) : 0, ledZ + (s.lightMount === 'swivel' ? 6 * Math.sin(angle) + 8.5 * Math.cos(angle) : 0));
    glow.position.set(0, 0, ledZ + 0.5);
    for (const wire of extras) wire.position.set(wire.userData.x, 0, s.lightHeight + standLift - LED_GAP / 2);
    if (litho) {
      litho.visible = true;
      litho.position.set(0, 0, s.baseHeight + lidLift);
      litho.rotation.set(0, 0, 0);
    }
    if (battery) {
      const info = design.batteryInfo;
      battery.visible = true;
      battery.position.set(0, info ? info.offsetY : 0, FLOOR_T + (info ? info.trayH / 2 : 8) + spread * 20);
    }
    if (carrier) {
      carrier.visible = Boolean(litho);
      carrier.position.set(0, 0, FLOOR_T + spread * 24);
    }
    for (const item of lithoEmitters) {
      item.mesh.position.z = item.baseZ + (item.moveWithCarrier ? spread * 24 : 0);
    }
    colorPlates.forEach((plate, index) => {
      plate.mesh.position.z = plate.baseZ - spread * (12 + index * 9) + lidLift;
    });
    for (const { mesh, side } of panels) {
      const [nx, ny] = SIDE_NORMAL[side];
      const offset = new THREE.Matrix4().makeTranslation(nx * 34 * spread, ny * 34 * spread, side === 'tube' ? 58 * spread : 0);
      mesh.matrix.copy(offset.multiply(panelMatrix(side, s.baseWidth, s.baseLength)));
      mesh.matrixWorldNeedsUpdate = true;
    }
    for (const { mesh, side, basePos } of panelMagnets) {
      const [nx, ny] = SIDE_NORMAL[side];
      mesh.position.set(basePos.x + nx * 34 * spread, basePos.y + ny * 34 * spread, basePos.z + (side === 'tube' ? 58 * spread : 0));
    }
    for (const cm of cornerMeshes) {
      cm.mesh.position.set(cm.baseX + cm.dirX * 42 * spread, cm.baseY + cm.dirY * 42 * spread, cm.baseZ + 12 * spread);
    }
    objects.invalidate();
  }, [design, exploded]);

  // Light parameters (colour/intensity are applied every frame in the render loop).
  useEffect(() => {
    const objects = objectsRef.current;
    if (!objects) return;
    const uniforms = objects.wall.material.uniforms;
    const settings = design?.settings;
    uniforms.ambient.value = (light.ambient / 100) ** 2 * 0.85 + 0.012;
    uniforms.ledSize.value = light.ledSize;
    uniforms.ledSize.value = light.ledSize;
    uniforms.wallColor.value.set(light.wallColor).convertSRGBToLinear();
    uniforms.lightColor.value.set(light.color).convertSRGBToLinear();
    uniforms.intensity.value = Math.max(0.05, light.brightness / 100);
    if (settings) {
      const box = boxSize(settings);
      const spec = stripCircuitSpec(settings);
      uniforms.stripColor.value.set(settings.stripColor).convertSRGBToLinear();
      uniforms.stripIntensity.value = settings.stripCircuit ? Math.max(0, settings.stripBrightness / 100) : 0;
      uniforms.stripZ.value = Math.max(1.5, spec.z1 * 0.85);
      uniforms.stripHalf.value.set(settings.shape === 'round' ? Math.max(6, box.r - WALL_T) : Math.max(6, box.ax - WALL_T), settings.shape === 'round' ? Math.max(6, box.r - WALL_T) : Math.max(6, box.ay - WALL_T));
      uniforms.stripWidth.value = spec.width;
      uniforms.largeShadow.value = settings.largeShadow ? 1 : 0;
      uniforms.shadowWidth.value = settings.shadowWidth;
      const ribbon = objects.parts?.stripMesh;
      if (ribbon) (ribbon.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.25 + settings.stripBrightness / 100 * 1.4;
    }
    objects.animated.current = light.effect !== 'steady';
    objects.invalidate();
  }, [light, design]);

  useEffect(() => {
    const objects = objectsRef.current;
    if (!objects) return;
    const modelView = view === 'model';
    objects.wall.visible = !modelView;
    objects.grid.visible = modelView;
    objects.scene.background = new THREE.Color(modelView ? '#202523' : '#141613');
    if (objects.parts) {
      (objects.parts.base.material as THREE.MeshStandardMaterial).color.set(modelView ? '#8b7d68' : '#4d473d');
      for (const { mesh } of objects.parts.panels) (mesh.material as THREE.MeshStandardMaterial).color.set(modelView ? '#d3bd96' : '#26272a');
    }
    if (design) {
      const prev = framedRef.current;
      const shouldReframe = !prev || prev.view !== view || prev.shape !== design.settings.shape || prev.resetKey !== resetKey || view === 'shadow';
      if (shouldReframe) {
        frame(objects, design, view);
        framedRef.current = { view, shape: design.settings.shape, resetKey };
      }
    }
    objects.invalidate();
  }, [design, view, resetKey]);

  // Close-up camera focus on a joint.
  useEffect(() => {
    if (!focusJointKey || !design || !objectsRef.current) return;
    focusJoint(objectsRef.current, design, exploded);
  }, [focusJointKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const footprintStyle = design ? {
    width: `${(design.settings.shape === 'round' ? design.settings.diameter : design.settings.baseWidth) / design.wallSize * 100}%`,
    height: `${(design.settings.shape === 'round' ? design.settings.diameter : design.settings.baseLength) / design.wallSize * 100}%`,
    borderRadius: design.settings.shape === 'round' ? '50%' : '3px',
  } : undefined;

  return (
    <div ref={containerRef} className="scene-canvas" aria-label="Интерактивный предпросмотр светильника">
      {unavailable && design && view !== 'model' && (
        <div className="scene-fallback" style={{ background: `radial-gradient(circle, ${light.color}, ${light.wallColor} 45%, #2b2a27)` }}>
          <div className="fallback-illustration">
            <img src={design.shadowCanvas.toDataURL()} alt="Расчётная тень на стене" />
            <div className="fallback-lamp" style={footprintStyle}><span /></div>
          </div>
        </div>
      )}
      {unavailable && view === 'model' && <div className="scene-unavailable">3D-предпросмотр недоступен. Развёртку и файлы STL по-прежнему можно открыть.</div>}
    </div>
  );
}
