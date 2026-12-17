import * as THREE from 'three';
import { concat, repairMesh, subtract, union, volume } from './csg';
import {
  STAND_R, cylinderDimensions, mountSocketDepth, mountThreadSpec, wireHoleRadius, type LampSettings,
} from './lampTypes';

export interface MountPart {
  id: string;
  name: string;
  file: string;
  note: string;
  geometry: THREE.BufferGeometry;
  /** Offset from the bottom of the assembled mount, mm. */
  z: number;
  /** Scene-only rotation, radians. STL stays in a flat print orientation. */
  rotation?: [number, number, number];
  explode: number;
  material: 'opaque' | 'diffuser' | 'pin';
  flip?: boolean;
}

function outward(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  if (volume(geometry) < 0) {
    if (geometry.index) {
      const index = geometry.index;
      for (let i = 0; i < index.count; i += 3) {
        const b = index.getX(i + 1), c = index.getX(i + 2);
        index.setX(i + 1, c); index.setX(i + 2, b);
      }
      index.needsUpdate = true;
    } else {
      const p = geometry.getAttribute('position');
      for (let i = 0; i < p.count; i += 3) {
        const b = [p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)];
        p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2));
        p.setXYZ(i + 2, b[0], b[1], b[2]);
      }
      p.needsUpdate = true;
    }
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** Closed revolved profile in (radius, z), converted to world Z-up coordinates. */
function lathe(profile: [number, number][], segments = 80): THREE.BufferGeometry {
  const points = profile.map(([r, z]) => new THREE.Vector2(r, z));
  const geometry = new THREE.LatheGeometry(points, segments);
  geometry.rotateX(Math.PI / 2);
  return outward(geometry);
}

function cylinder(radius: number, height: number, z = 0, segments = 48): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(radius, radius, height, segments);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0, z);
  return geometry;
}

function box(x: number, y: number, z: number, px = 0, py = 0, pz = 0) {
  const geometry = new THREE.BoxGeometry(x, y, z);
  geometry.translate(px, py, pz);
  return geometry;
}

/** A closed shell (outer/inner walls and annular end faces), not an open surface. */
function sleeve(outer: number, inner: number, height: number): THREE.BufferGeometry {
  return lathe([[inner, 0], [outer, 0], [outer, height], [inner, height], [inner, 0]]);
}

function boreGeometry(radius: number, height: number, z = 0): THREE.BufferGeometry {
  return cylinder(radius, height, z, 40);
}

/** Trapezoidal 60°-like FDM-friendly thread ridge wave in [0..1]. */
function threadWave(phase: number): number {
  const p = ((phase % 1) + 1) % 1;
  if (p < 0.14) return 0;
  if (p < 0.42) return (p - 0.14) / 0.28;
  if (p < 0.58) return 1;
  if (p < 0.86) return (0.86 - p) / 0.28;
  return 0;
}

/** Watertight modulated cylinder solid (z0..z1) whose outer radius varies with (angle, z). */
export function buildThreadedSolid(
  z0: number,
  z1: number,
  minorR: number,
  depth: number,
  pitch: number,
  leadIn = 0.55,
  segments = 48,
  stepsPerPitch = 8,
): THREE.BufferGeometry {
  const height = z1 - z0;
  const rows = Math.max(8, Math.ceil((height / Math.max(0.5, pitch)) * stepsPerPitch));
  const positions: number[] = [];
  const indices: number[] = [];

  for (let iz = 0; iz <= rows; iz++) {
    const f = iz / rows;
    const z = z0 + f * height;
    const distStart = z - z0;
    const distEnd = z1 - z;
    const fade = Math.min(1, Math.min(distStart, distEnd) / Math.max(0.2, leadIn));
    for (let ia = 0; ia < segments; ia++) {
      const a = (ia / segments) * Math.PI * 2;
      const phase = (z - z0) / pitch - a / (Math.PI * 2);
      const r = minorR + threadWave(phase) * depth * fade;
      positions.push(Math.cos(a) * r, Math.sin(a) * r, z);
    }
  }
  const bottomCenter = positions.length / 3;
  positions.push(0, 0, z0);
  const topCenter = positions.length / 3;
  positions.push(0, 0, z1);

  const ring = (iz: number, ia: number) => iz * segments + (ia % segments);
  for (let iz = 0; iz < rows; iz++) {
    for (let ia = 0; ia < segments; ia++) {
      const a = ring(iz, ia), b = ring(iz, ia + 1), c = ring(iz + 1, ia + 1), d = ring(iz + 1, ia);
      indices.push(a, b, c, a, c, d);
    }
  }
  for (let ia = 0; ia < segments; ia++) {
    indices.push(bottomCenter, ring(0, ia + 1), ring(0, ia));
    indices.push(topCenter, ring(rows, ia), ring(rows, ia + 1));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return outward(geometry);
}

/** Watertight hollow threaded tube (z0..z1) for the upper tip of the stand. */
export function buildThreadedStandTube(
  z0: number,
  z1: number,
  wireR: number,
  minorR: number,
  depth: number,
  pitch: number,
  segments = 48,
  stepsPerPitch = 8,
): THREE.BufferGeometry {
  const height = z1 - z0;
  const rows = Math.max(8, Math.ceil((height / Math.max(0.5, pitch)) * stepsPerPitch));
  const positions: number[] = [];
  const indices: number[] = [];
  for (let iz = 0; iz <= rows; iz++) {
    const z = z0 + (iz / rows) * height;
    const fade = Math.min(1, Math.min(z - z0, z1 - z) / 0.55);
    for (let ia = 0; ia < segments; ia++) {
      const a = (ia / segments) * Math.PI * 2;
      const r = minorR + threadWave((z - z0) / pitch - a / (Math.PI * 2)) * depth * fade;
      positions.push(Math.cos(a) * r, Math.sin(a) * r, z);
    }
  }
  const innerOffset = positions.length / 3;
  for (let iz = 0; iz <= rows; iz++) {
    const z = z0 + (iz / rows) * height;
    for (let ia = 0; ia < segments; ia++) {
      const a = (ia / segments) * Math.PI * 2;
      positions.push(Math.cos(a) * wireR, Math.sin(a) * wireR, z);
    }
  }
  const oAt = (iz: number, ia: number) => iz * segments + (ia % segments);
  const iAt = (iz: number, ia: number) => innerOffset + iz * segments + (ia % segments);
  for (let iz = 0; iz < rows; iz++) {
    for (let ia = 0; ia < segments; ia++) {
      indices.push(oAt(iz, ia), oAt(iz, ia + 1), oAt(iz + 1, ia + 1), oAt(iz, ia), oAt(iz + 1, ia + 1), oAt(iz + 1, ia));
      indices.push(iAt(iz, ia), iAt(iz + 1, ia + 1), iAt(iz, ia + 1), iAt(iz, ia), iAt(iz + 1, ia), iAt(iz + 1, ia + 1));
    }
  }
  for (let ia = 0; ia < segments; ia++) {
    indices.push(oAt(0, ia), iAt(0, ia), iAt(0, ia + 1), oAt(0, ia), iAt(0, ia + 1), oAt(0, ia + 1));
    indices.push(oAt(rows, ia), oAt(rows, ia + 1), iAt(rows, ia + 1), oAt(rows, ia), iAt(rows, ia + 1), iAt(rows, ia));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return outward(geometry);
}

/**
 * Cuts the mount's bottom socket (matching press, thread, bayonet, pin, or glue) plus
 * a continuous wire bore up to `totalHeight`.
 */
function cutMountSocket(body: THREE.BufferGeometry, s: LampSettings, socketDepth: number, totalHeight: number, wireR: number): THREE.BufferGeometry {
  const clear = Math.max(0.08, s.clearance * 0.5);
  const cutters: THREE.BufferGeometry[] = [];
  if (s.mountJoint === 'thread') {
    const t = mountThreadSpec(s);
    const threadClear = Math.max(0.12, s.clearance * 0.65);
    const socket = buildThreadedSolid(-1.0, socketDepth, t.minorR + threadClear, t.depth, t.pitch, 0.55, 48, 8);
    const leadIn = lathe([[0, -1], [t.majorR + threadClear + 0.35, -1], [t.majorR + threadClear + 0.35, 0.3], [t.minorR + threadClear, 0.85], [0, 0.85], [0, -1]], 40);
    cutters.push(socket, leadIn);
  } else {
    const extra = s.mountJoint === 'glue' ? 0.16 : 0;
    const socketR = STAND_R + clear + extra;
    cutters.push(boreGeometry(socketR, socketDepth + 1.0, (socketDepth - 1.0) / 2));
    if (s.mountJoint === 'bayonet') {
      const slotZ = Math.min(socketDepth - 1.2, Math.max(1.8, socketDepth * 0.6));
      for (const dir of [-1, 1]) {
        const vert = box(1.9, 1.8, slotZ + 1.8, dir * (socketR + 0.35), 0, (slotZ + 0.4) / 2 - 0.5);
        const horiz = box(1.8, 3.2, 1.9, dir * (socketR + 0.35), dir * 1.1, slotZ);
        cutters.push(vert, horiz);
      }
    } else if (s.mountJoint === 'pin') {
      const pinZ = Math.max(1.6, socketDepth * 0.52);
      const pinR = Math.max(0.6, (s.mountPinDiameter + s.clearance) / 2);
      const hole = cylinder(pinR, 18, 0, 28);
      hole.rotateY(Math.PI / 2);
      hole.translate(0, 0, pinZ);
      cutters.push(hole);
    }
  }
  cutters.push(boreGeometry(wireR, totalHeight + 2, totalHeight / 2));
  // Subtract overlapping cutters sequentially so CSG never meets self-intersecting tool shells.
  let result = repairMesh(body.clone());
  for (const cutter of cutters) {
    const next = subtract(result, cutter);
    result.dispose();
    cutter.dispose();
    result = next;
  }
  return outward(repairMesh(result));
}

function jointNote(s: LampSettings, socketDepth: number): string {
  if (s.mountJoint === 'thread') {
    const t = mountThreadSpec(s);
    return `Резьба (шаг ${t.pitch.toFixed(1)} мм, длина ${Math.min(t.length, socketDepth).toFixed(1)} мм) — вкручивается в стойку.`;
  }
  if (s.mountJoint === 'bayonet') return 'Байонетный замок: наденьте на штифты стойки и поверните.';
  if (s.mountJoint === 'pin') return `Отверстие под штифт/винт Ø${s.mountPinDiameter.toFixed(1)} мм.`;
  if (s.mountJoint === 'glue') return 'Свободная посадка на стойку под вклейку.';
  return `Плотная посадка на стойку, глубина ${socketDepth.toFixed(1)} мм.`;
}

function cylinderParts(s: LampSettings): MountPart[] {
  const d = cylinderDimensions(s);
  const r = d.diameter / 2;
  const wire = Math.min(wireHoleRadius(s), Math.max(0.4, d.tongueRadius - 0.8));
  const socketDepth = mountSocketDepth(s);
  const bottomSolid = lathe([
    [0, 0], [r, 0], [r, d.cap], [d.tongueRadius, d.cap],
    [d.tongueRadius, d.cap + d.overlap], [0, d.cap + d.overlap], [0, 0],
  ]);
  const bottom = cutMountSocket(bottomSolid, s, socketDepth, d.cap + d.overlap, wire);
  bottomSolid.dispose();

  const diffuser = sleeve(r, r - d.diffuserWall, d.sleeveHeight);
  const top = lathe([
    [wire, 0], [d.tongueRadius, 0], [d.tongueRadius, d.overlap],
    [r, d.overlap], [r, d.overlap + d.cap], [wire, d.overlap + d.cap], [wire, 0],
  ]);
  return [
    {
      id: 'mount-bottom', name: 'Цилиндр: нижняя крышка', file: '03b-cilindr-nizhnyaya.stl',
      note: `Плоским дном на стол. ${jointNote(s, socketDepth)} Канал Ø${s.wireHole.toFixed(1)} мм.`,
      geometry: bottom, z: 0, explode: 0, material: 'opaque',
    },
    {
      id: 'mount-diffuser', name: 'Цилиндр: рассеиватель', file: '03c-cilindr-rasseivatel.stl',
      note: `Печатать отдельно белым/полупрозрачным PLA или PETG, вертикально. Стенка ${d.diffuserWall.toFixed(1)} мм; высота ${d.sleeveHeight.toFixed(1)} мм.`,
      geometry: diffuser, z: d.cap, explode: 18, material: 'diffuser',
    },
    {
      id: 'mount-top', name: 'Цилиндр: верхняя крышка', file: '03d-cilindr-verkhnyaya.stl',
      note: `Плоской наружной стороной на стол, шипом вверх. Отверстие Ø${s.wireHole.toFixed(1)} мм для вентиляции/проводов.`,
      geometry: top, z: d.height - d.cap - d.overlap, explode: 36, material: 'opaque', flip: true,
    },
  ];
}

function swivelParts(s: LampSettings): MountPart[] {
  const wire = wireHoleRadius(s);
  const socketDepth = mountSocketDepth(s);
  const hub = lathe([[0, 0], [6.2, 0], [6.2, 4.2], [4.8, 4.2], [4.8, 10], [0, 10], [0, 0]]);
  const ears = [box(3, 8, 10, -5, 0, 11), box(3, 8, 10, 5, 0, 11)];
  const baseRaw = union(hub, concat(ears));
  const pivot = cylinder(1.6, 16, 0, 40);
  pivot.rotateY(Math.PI / 2); pivot.translate(0, 0, 13);
  const baseWithPivot = subtract(baseRaw, pivot);
  const base = cutMountSocket(baseWithPivot, s, socketDepth, 10, wire);
  hub.dispose(); ears.forEach(g => g.dispose()); baseRaw.dispose(); pivot.dispose(); baseWithPivot.dispose();

  // Single extruded outline: ears and LED cradle are connected without boolean unions.
  const radius = s.ledSocketDiameter / 2 + 2;
  const cy = 6;
  const arc = Math.asin(3 / radius);
  const ix = Math.cos(arc) * radius;
  const shape = new THREE.Shape();
  shape.moveTo(-6.5, -3); shape.lineTo(6.5, -3); shape.lineTo(6.5, 3);
  shape.lineTo(ix, 3); shape.absarc(0, cy, radius, -arc, Math.PI + arc, false);
  shape.lineTo(-6.5, 3); shape.closePath();
  const headRaw = new THREE.ExtrudeGeometry(shape, { depth: 10, bevelEnabled: false, curveSegments: 48 });
  headRaw.translate(0, 0, -3);
  const headPivot = cylinder(1.6, 16, 0, 40); headPivot.rotateY(Math.PI / 2);
  const ledR = s.ledSocketDiameter / 2;
  const ledBore = lathe([[0, -4], [wire, -4], [wire, -1], [ledR, -1], [ledR, 8], [0, 8], [0, -4]]);
  ledBore.translate(0, cy, 0);
  const head = subtract(headRaw, concat([headPivot, ledBore]));
  headRaw.dispose(); headPivot.dispose(); ledBore.dispose();

  const pin = cylinder(1.4, 14, 0, 32);
  return [
    { id: 'mount-swivel-base', name: 'Поворотный: основание', file: '03b-povorot-osnovanie.stl', note: `Плоским дном на стол. Два уха с отверстием Ø3,2 мм. ${jointNote(s, socketDepth)}`, geometry: base, z: 0, explode: 0, material: 'opaque' },
    { id: 'mount-swivel-head', name: 'Поворотный: головка LED', file: '03c-povorot-golovka.stl', note: `Гнездо Ø${s.ledSocketDiameter.toFixed(1)} мм. Печатать плоской стороной на стол, затем надеть на ось.`, geometry: head, z: 13, rotation: [s.swivelAngle * Math.PI / 180, 0, 0], explode: 18, material: 'opaque' },
    { id: 'mount-swivel-pin', name: 'Поворотный: ось', file: '03d-povorot-os.stl', note: 'Печатать вертикально. Можно заменить винтом M3×14; ось Ø2,8 мм с зазором 0,4 мм.', geometry: pin, z: 13, rotation: [0, Math.PI / 2, 0], explode: 30, material: 'pin' },
  ];
}

function clipParts(s: LampSettings): MountPart[] {
  const gap = s.clipWidth + s.clearance;
  const socketDepth = mountSocketDepth(s);
  const t = 1.8, span = gap + t * 2 + 4;
  const shape = new THREE.Shape();
  const profile: [number, number][] = [
    [-span / 2, 0], [span / 2, 0], [span / 2, 3], [gap / 2 + t, 3],
    [gap / 2 + t, 15.5], [gap / 2 - 1.2, 15.5], [gap / 2 - 1.2, 13.5],
    [gap / 2, 13.5], [gap / 2, 3], [3, 3], [3, 7], [-3, 7], [-3, 3],
    [-gap / 2, 3], [-gap / 2, 13.5], [-gap / 2 + 1.2, 13.5], [-gap / 2 + 1.2, 15.5],
    [-gap / 2 - t, 15.5], [-gap / 2 - t, 3], [-span / 2, 3],
  ];
  profile.forEach(([x, z], i) => i ? shape.lineTo(x, z) : shape.moveTo(x, z));
  shape.closePath();
  const raw = new THREE.ExtrudeGeometry(shape, { depth: 8, bevelEnabled: false });
  raw.rotateX(Math.PI / 2); raw.translate(0, 4, 0);
  const geometry = cutMountSocket(raw, s, socketDepth, 16, wireHoleRadius(s));
  raw.dispose();
  return [{
    id: 'mount-clip', name: 'Пружинная клипса', file: '03b-pruzhinnaya-klipsa.stl',
    note: `Плоским основанием на стол. Посадка платы/ленты ${s.clipWidth} мм. ${jointNote(s, socketDepth)}`,
    geometry, z: 0, explode: 0, material: 'opaque',
  }];
}

/**
 * X-shaped hub with a central square block: the 4 flat middle faces of the square stay
 * unobstructed for mounting LED strips/chips, and 4 diagonal arms extend at 45°.
 */
function xSquareParts(s: LampSettings): MountPart[] {
  const hs = s.xSquareSize / 2;
  const h = s.xHeight;
  const L = s.xArmLength;
  const u = Math.SQRT1_2;
  const halfArm = Math.min(s.xArmWidth / 2, hs * 0.45);
  const d = Math.min(2 * halfArm * u, hs * 0.68);
  const aw = (d / (2 * u));

  // Build exact CCW 2D outline: 4 corners with diagonal arms, flat square side between each pair.
  const armPoints = (sx: number, sy: number): [number, number][] => {
    // Rotate (+1, +1) corner template by quadrant signs; keep ordering CCW.
    const baseTipX = hs + L * u;
    const baseTipY = hs + L * u;
    const p1: [number, number] = [hs, hs - d];
    const p2: [number, number] = [baseTipX + aw * u, baseTipY - aw * u];
    const p3: [number, number] = [baseTipX - aw * u, baseTipY + aw * u];
    const p4: [number, number] = [hs - d, hs];
    const rot = (x: number, y: number): [number, number] => {
      if (sx === 1 && sy === 1) return [x, y];
      if (sx === -1 && sy === 1) return [-y, x];
      if (sx === -1 && sy === -1) return [-x, -y];
      return [y, -x];
    };
    return [rot(...p1), rot(...p2), rot(...p3), rot(...p4)];
  };

  const outline: [number, number][] = [
    ...armPoints(1, 1),
    ...armPoints(-1, 1),
    ...armPoints(-1, -1),
    ...armPoints(1, -1),
  ];
  const shape = new THREE.Shape();
  outline.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  shape.closePath();

  const raw = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
  const socketDepth = mountSocketDepth(s);
  const geometry = cutMountSocket(raw, s, socketDepth, h, wireHoleRadius(s));
  raw.dispose();
  const faceWidth = Math.max(0, +(2 * (hs - d)).toFixed(1));
  return [{
    id: 'mount-x-square', name: 'X-квадрат для LED', file: '03b-x-kvadrat-led.stl',
    note: `Плоским дном на стол, без поддержек. Квадрат ${s.xSquareSize}×${s.xSquareSize} мм (плоская грань ~${faceWidth} мм), 4 луча по ${L} мм. ${jointNote(s, socketDepth)}`,
    geometry, z: 0, explode: 0, material: 'opaque',
  }];
}

export function buildMountParts(s: LampSettings): MountPart[] {
  if (s.lightMount === 'swivel') return swivelParts(s);
  if (s.lightMount === 'clip') return clipParts(s);
  if (s.lightMount === 'xSquare') return xSquareParts(s);
  return cylinderParts(s);
}

export function mountAssemblyNotes(s: LampSettings): string[] {
  const jNote = s.mountJoint === 'thread'
    ? `Соединение со стойкой: резьба (шаг ${s.mountThreadPitch.toFixed(1)} мм, глубина ${s.mountThreadDepth.toFixed(2)} мм). Аккуратно вкрутите крепление в верхушку стойки.`
    : s.mountJoint === 'bayonet'
      ? 'Соединение со стойкой: байонет. Наденьте до упора на штифты стойки и поверните.'
      : s.mountJoint === 'pin'
        ? `Соединение со стойкой: поперечный штифт/винт M2 (отверстие Ø${s.mountPinDiameter.toFixed(1)} мм).`
        : s.mountJoint === 'glue'
          ? 'Соединение со стойкой: вклейте на суперклей или эпоксидку.'
          : 'Соединение со стойкой: плотная посадка на трении.';

  if (s.lightMount === 'cylinder') {
    const d = cylinderDimensions(s);
    return [
      `Цилиндр Ø${d.diameter} × ${d.height} мм печатается тремя отдельными файлами: нижняя крышка, рассеиватель и верхняя крышка.`,
      jNote,
      `Пропустите провода через канал Ø${s.wireHole.toFixed(1)} мм.`,
      `Вставьте рассеиватель (стенка ${d.diffuserWall.toFixed(1)} мм) на шип нижней крышки, затем закройте верхней крышкой. Глубина посадки ${d.overlap.toFixed(1)} мм, зазор ${s.clearance.toFixed(2)} мм.`,
      'Рассеиватель печатайте белым или натуральным полупрозрачным PLA/PETG. Крышки — непрозрачным пластиком.',
    ];
  }
  if (s.lightMount === 'xSquare') {
    return [
      `X-квадрат: центральный квадрат ${s.xSquareSize}×${s.xSquareSize}×${s.xHeight} мм с 4 диагональными лучами по ${s.xArmLength} мм.`,
      jNote,
      `Наклейте светодиоды или отрезки LED-ленты на 4 плоские грани центрального квадрата; провода пропустите через канал Ø${s.wireHole.toFixed(1)} мм.`,
    ];
  }
  if (s.lightMount === 'swivel') return [
    'Основание крепится к стойке. Головка поворачивается вокруг оси M3; ось можно напечатать отдельно или заменить винтом M3×14.',
    jNote,
    `Вставьте LED в гнездо Ø${s.ledSocketDiameter.toFixed(1)} мм, пропустите провода через канал Ø${s.wireHole.toFixed(1)} мм и установите нужный наклон (${s.swivelAngle}°).`,
  ];
  return [
    `Пружинная клипса рассчитана на плату/ленту шириной ${s.clipWidth} мм. Вставьте её сверху между гибкими губками.`,
    jNote,
    'Печатайте PETG для упругости. Провода проходят через центральный канал.',
  ];
}
