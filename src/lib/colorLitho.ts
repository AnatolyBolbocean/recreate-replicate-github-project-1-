import * as THREE from 'three';
import { cmykFromSrgb, hexToLinear, linearToSrgb, subtractiveTransmission, toneMap, type RGB } from './color';
import { FLANGE_R, type LampSettings } from './lampTypes';
import {
  lidHalf, lidHoleRadius, lithoIllumination, lithoMap, lithoRange, lithoThicknessAt, lithoUv, sampleGrid, type LithoSource,
} from './litho';

export type ColorChannel = 'c' | 'm' | 'y';

/** The three subtractive filters print as separate thin plates in transparent filament. */
export const COLOR_CHANNELS: { id: ColorChannel; label: string; short: string; file: string; fil: string; hex: string }[] = [
  { id: 'c', label: 'Голубой фильтр (Cyan)', short: 'Cyan', file: '10a-litografiya-goluboy.stl', fil: 'прозрачный голубой PLA/PETG', hex: '#22b7d6' },
  { id: 'm', label: 'Пурпурный фильтр (Magenta)', short: 'Magenta', file: '10b-litografiya-purpurnyy.stl', fil: 'прозрачный пурпурный PLA/PETG', hex: '#d53a9b' },
  { id: 'y', label: 'Жёлтый фильтр (Yellow)', short: 'Yellow', file: '10c-litografiya-zheltyy.stl', fil: 'прозрачный жёлтый PLA/PETG', hex: '#e8c93f' },
];

const INK_BASE = 0.32;

function bilinearColor(source: LithoSource, u: number, v: number): [number, number, number] {
  const { width, height } = source;
  const fx = Math.max(0, Math.min(width - 1.001, u * (width - 1)));
  const fy = Math.max(0, Math.min(height - 1.001, (1 - v) * (height - 1)));
  const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
  const x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1);
  const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
  if (!source.rgb) {
    const g = source.gray;
    const value = (g[y0 * width + x0] * w00 + g[y0 * width + x1] * w10 + g[y1 * width + x0] * w01 + g[y1 * width + x1] * w11) / 255;
    return [value, value, value];
  }
  const rgb = source.rgb;
  const mix = (c: number) => (
    rgb[(y0 * width + x0) * 3 + c] * w00 + rgb[(y0 * width + x1) * 3 + c] * w10
    + rgb[(y1 * width + x0) * 3 + c] * w01 + rgb[(y1 * width + x1) * 3 + c] * w11
  ) / 255;
  return [mix(0), mix(1), mix(2)];
}

function inkAt(s: LampSettings, source: LithoSource, half: { x: number; y: number }, x: number, y: number, uv = lithoUv(s, source, half.x, half.y)) {
  const coords = uv(x, y);
  if (!coords) return { c: 0, m: 0, y: 0, k: 0 };
  const [r, g, b] = bilinearColor(source, coords[0], coords[1]);
  const ink = cmykFromSrgb(r, g, b, s.lithoColorSaturation);
  return s.lithoInvert ? { c: 1 - ink.c, m: 1 - ink.m, y: 1 - ink.y, k: 1 - ink.k } : ink;
}

/** Uniform CCW perimeter samples of the printable image area. */
function platePerimeter(half: { x: number; y: number; round: boolean }, inset: number): [number, number][] {
  if (half.round) {
    const r = Math.max(6, half.x - inset);
    return Array.from({ length: 120 }, (_, i) => {
      const a = (i / 120) * Math.PI * 2;
      return [Math.cos(a) * r, Math.sin(a) * r];
    });
  }
  const hx = Math.max(6, half.x - inset), hy = Math.max(6, half.y - inset);
  const nx = Math.max(24, Math.round((2 * hx) / 1.6)), ny = Math.max(24, Math.round((2 * hy) / 1.6));
  const points: [number, number][] = [];
  for (let i = 0; i < nx; i++) points.push([-hx + (2 * hx * i) / nx, -hy]);
  for (let i = 0; i < ny; i++) points.push([hx, -hy + (2 * hy * i) / ny]);
  for (let i = 0; i < nx; i++) points.push([hx - (2 * hx * i) / nx, hy]);
  for (let i = 0; i < ny; i++) points.push([-hx, hy - (2 * hy * i) / ny]);
  return points;
}

function ensureOutward(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position');
  const index = geometry.getIndex();
  let volume = 0;
  const count = index ? index.count : position.count;
  const v = (i: number) => (index ? index.getX(i) : i);
  for (let i = 0; i < count; i += 3) {
    const a = v(i), b = v(i + 1), c = v(i + 2);
    const ax = position.getX(a), ay = position.getY(a), az = position.getZ(a);
    const bx = position.getX(b), by = position.getY(b), bz = position.getZ(b);
    const cx = position.getX(c), cy = position.getY(c), cz = position.getZ(c);
    volume += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }
  if (volume < 0) {
    const array = geometry.index
      ? geometry.index.array as ArrayLike<number>
      : null;
    if (array) {
      const copy = Array.from(array);
      for (let i = 0; i < copy.length; i += 3) { copy[i + 1] = array[i + 2]; copy[i + 2] = array[i + 1]; }
      geometry.setIndex(copy);
    } else {
      const copy = new Float32Array(position.array as ArrayLike<number>);
      for (let i = 0; i < copy.length; i += 9) for (let k = 0; k < 3; k++) {
        copy[i + 3 + k] = position.array[i + 6 + k] as number;
        copy[i + 6 + k] = position.array[i + 3 + k] as number;
      }
      geometry.setAttribute('position', new THREE.BufferAttribute(copy, 3));
    }
  }
  geometry.computeVertexNormals();
}

/**
 * One CMY filter plate: a flat top at z=0 for the print bed and a relief underneath whose
 * depth is the ink amount of that channel. Watertight ring-grid with the stand flange hole.
 */
function plateGeometry(s: LampSettings, source: LithoSource, channel: ColorChannel): THREE.BufferGeometry {
  const half = lidHalf(s);
  const inset = Math.max(1.2, Math.min(s.lithoBorder, Math.min(half.x, half.y) * 0.2));
  const outline = platePerimeter(half, inset + Math.max(0.25, s.clearance * 0.5));
  const hole = FLANGE_R + 1.6;
  const inner = outline.map(([x, y]): [number, number] => {
    const length = Math.hypot(x, y) || 1;
    return [(x / length) * hole, (y / length) * hole];
  });
  const steps = s.lithoSmooth ? 34 : 20;
  const rings: [number, number][][] = [];
  for (let r = 0; r <= steps; r++) {
    const f = r / steps;
    rings.push(inner.map(([ix, iy], k) => [ix + (outline[k][0] - ix) * f, iy + (outline[k][1] - iy) * f]));
  }
  const segments = outline.length;
  const maxT = Math.max(0.4, s.lithoLayerT);
  const positions: number[] = [], indices: number[] = [];
  const uv = lithoUv(s, source, half.x, half.y);
  const thickness = (x: number, y: number) => {
    const ink = inkAt(s, source, half, x, y, uv);
    return INK_BASE + Math.max(0, Math.min(1, ink[channel])) * (maxT - INK_BASE);
  };
  for (const ring of rings) for (const [x, y] of ring) positions.push(x, y, 0);
  const back = positions.length / 3;
  for (const ring of rings) for (const [x, y] of ring) positions.push(x, y, -thickness(x, y));
  const at = (r: number, k: number) => r * segments + (k % segments);
  for (let r = 0; r < rings.length - 1; r++) {
    for (let k = 0; k < segments; k++) {
      const a = at(r, k), b = at(r, k + 1), c = at(r + 1, k + 1), d = at(r + 1, k);
      indices.push(a, d, c, a, c, b);
      indices.push(back + a, back + c, back + d, back + a, back + b, back + c);
    }
  }
  for (let k = 0; k < segments; k++) {
    // Inner boundary: the solid lies outside the hole, so its face points to the hole centre.
    const a = at(0, k), b = at(0, k + 1);
    indices.push(a, b, back + b, a, back + b, back + a);
    // Outer boundary: the side wall must face away from the plate.
    const c = at(rings.length - 1, k), d = at(rings.length - 1, k + 1);
    indices.push(c, back + d, d, c, back + c, back + d);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  ensureOutward(geometry);
  return geometry;
}

export interface ColorPlate {
  channel: ColorChannel;
  label: string;
  file: string;
  filament: string;
  hex: string;
  geometry: THREE.BufferGeometry;
  z: number;
}

export function buildColorPlates(s: LampSettings, source: LithoSource | null): ColorPlate[] {
  if (!source) return [];
  return COLOR_CHANNELS.map((channel, index) => ({
    channel: channel.id,
    label: channel.label,
    file: channel.file,
    filament: channel.fil,
    hex: channel.hex,
    geometry: plateGeometry(s, source, channel.id),
    z: -index * (s.lithoLayerT + 0.05),
  }));
}

export function disposeColorPlates(plates: ColorPlate[]) {
  plates.forEach(plate => plate.geometry.dispose());
}

/**
 * Physically inspired colour preview: light from the cavity passes through the neutral relief
 * and the three subtractive filter plates, then is tone-mapped to sRGB.
 */
export function renderColorLitho(s: LampSettings, source: LithoSource | null, lightColor: string, brightness: number): HTMLCanvasElement | null {
  if (!source) return null;
  const half = lidHalf(s);
  const longest = 512;
  const ratio = half.x / half.y;
  const width = ratio >= 1 ? longest : Math.max(64, Math.round(longest * ratio));
  const height = ratio >= 1 ? Math.max(64, Math.round(longest / ratio)) : longest;
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const pixels = context.createImageData(width, height);
  const map = lithoMap(s, source, half.x, half.y);
  const holeR = lidHoleRadius(s);
  const { minT } = lithoRange(s);
  const gw = Math.max(40, Math.round(width / 6)), gh = Math.max(40, Math.round(height / 6));
  const illumination = lithoIllumination(s, half, gw, gh);
  const light = hexToLinear(lightColor);
  const uv = lithoUv(s, source, half.x, half.y);
  const gain = Math.max(0.1, brightness / 100) * 2.7;

  for (let py = 0; py < height; py++) {
    const v = (py + 0.5) / height;
    const y = (0.5 - v) * 2 * half.y;
    for (let px = 0; px < width; px++) {
      const u = (px + 0.5) / width;
      const x = (u - 0.5) * 2 * half.x;
      const r = Math.hypot(x, y);
      if ((half.round && r > half.x) || r < holeR) continue;
      const lidThickness = lithoThicknessAt(s, map, x, y, half, holeR);
      const ink = inkAt(s, source, half, x, y, uv);
      const transmission = subtractiveTransmission({
        c: ink.c * s.lithoLayerT * 1.15,
        m: ink.m * s.lithoLayerT * 1.15,
        y: ink.y * s.lithoLayerT * 1.15,
        k: Math.max(0, lidThickness - minT) * 3.1,
      });
      const illum = sampleGrid(illumination, gw, gh, u, v) * gain;
      const linear: RGB = [light[0] * transmission[0] * illum, light[1] * transmission[1] * illum, light[2] * transmission[2] * illum];
      const mapped = toneMap(linear, 1.0).map(linearToSrgb);
      const i = (py * width + px) * 4;
      pixels.data[i] = Math.round(Math.max(0, Math.min(1, mapped[0])) * 255);
      pixels.data[i + 1] = Math.round(Math.max(0, Math.min(1, mapped[1])) * 255);
      pixels.data[i + 2] = Math.round(Math.max(0, Math.min(1, mapped[2])) * 255);
      pixels.data[i + 3] = 255;
    }
  }
  context.putImageData(pixels, 0, 0);
  return canvas;
}
