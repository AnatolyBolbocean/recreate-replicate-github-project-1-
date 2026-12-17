import * as THREE from 'three';
import { concat, repairMesh, subtract, union, volume } from './csg';
import { jointOps, type JointOps } from './joints';
import {
  FLANGE_R, FLANGE_T, FLOOR_T, LID_T, RIM_H, RIM_W, SCREW_HEAD, SCREW_HOLE, STAND_R, WALL_T,
  batterySpec, boxSize, effectiveLidFit, lidHasRim, lidLockPositions, lidRimHeight, magnetSpec,
  mountSocketDepth, mountThreadSpec, standStart, standTopZ, stripCircuitSpec, wireHoleRadius,
  type BatterySpec, type LampSettings,
} from './lampTypes';
import {
  lidHalf, lidHoleRadius, lightTipHeight, lithoMap, lithoRange, lithoThicknessAt, pointLedSources, stripLayout, type LithoSource,
} from './litho';
import { buildThreadedStandTube } from './lightMounts';

export type { LithoSource } from './litho';

const CURVE = 96;

/** Keeps only positions (non-indexed) so different generators can be merged into one part. */
function positionsOnly(geometry: THREE.BufferGeometry): Float32Array {
  const source = geometry.index ? geometry.toNonIndexed() : geometry;
  const array = Float32Array.from(source.getAttribute('position').array as ArrayLike<number>);
  if (source !== geometry) source.dispose();
  geometry.dispose();
  return array;
}

/** Every shell is checked separately, so all faces point outward. */
function outward(positions: Float32Array): Float32Array {
  const probe = new THREE.BufferGeometry();
  probe.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const flipped = volume(probe) < 0;
  probe.dispose();
  if (!flipped) return positions;
  for (let i = 0; i < positions.length; i += 9) {
    for (let k = 0; k < 3; k++) {
      const t = positions[i + 3 + k];
      positions[i + 3 + k] = positions[i + 6 + k];
      positions[i + 6 + k] = t;
    }
  }
  return positions;
}

export function mergeShells(shells: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const arrays = shells.map(shell => outward(positionsOnly(shell)));
  const total = arrays.reduce((sum, array) => sum + array.length, 0);
  const merged = new Float32Array(total);
  let offset = 0;
  for (const array of arrays) { merged.set(array, offset); offset += array.length; }
  // Lathe seams produce values like sin(2π) ≈ -1e-16. Only snap near-zero noise; rounding real
  // coordinates would break welded edges on dense meshes.
  for (let i = 0; i < merged.length; i++) if (Math.abs(merged[i]) < 1e-7) merged[i] = 0;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(merged, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function extrude(shape: THREE.Shape, depth: number, z = 0): THREE.BufferGeometry {
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: CURVE });
  if (z) geometry.translate(0, 0, z);
  return geometry;
}

function rectPath(path: THREE.Path, hx: number, hy: number) {
  path.moveTo(-hx, -hy); path.lineTo(hx, -hy); path.lineTo(hx, hy); path.lineTo(-hx, hy); path.closePath();
}

function outline(s: LampSettings, offset: number): THREE.Shape {
  const box = boxSize(s);
  const shape = new THREE.Shape();
  if (s.shape === 'round') shape.absarc(0, 0, box.r + offset, 0, Math.PI * 2, false);
  else rectPath(shape, box.ax + offset, box.ay + offset);
  return shape;
}

function outlineHole(s: LampSettings, offset: number): THREE.Path {
  const box = boxSize(s);
  const path = new THREE.Path();
  if (s.shape === 'round') path.absarc(0, 0, box.r + offset, 0, Math.PI * 2, true);
  else rectPath(path, box.ax + offset, box.ay + offset);
  return path;
}

function ring(s: LampSettings, outer: number, inner: number): THREE.Shape {
  const shape = outline(s, outer);
  shape.holes.push(outlineHole(s, inner));
  return shape;
}

/** Keyhole: the screw head enters the round hole, then the lamp slides down onto the slot. */
function keyhole(x: number, y: number): THREE.Path {
  const head = 4, half = 2.1, length = 7;
  const h = Math.sqrt(head * head - half * half);
  const path = new THREE.Path();
  path.moveTo(x + half, y + h);
  path.lineTo(x + half, y + length);
  path.absarc(x, y + length, half, 0, Math.PI, false);
  path.lineTo(x - half, y + h);
  path.absarc(x, y, head, Math.atan2(h, -half), Math.atan2(h, half) + Math.PI * 2, false);
  path.closePath();
  return path;
}

export function keyholePositions(s: LampSettings): [number, number][] {
  const box = boxSize(s);
  if (s.shape === 'round') {
    const inner = box.r - WALL_T;
    if (inner < 22) return [];
    return [[-inner * 0.42, inner * 0.22], [inner * 0.42, inner * 0.22]];
  }
  const ix = box.ax - WALL_T, iy = box.ay - WALL_T;
  if (ix < 18 || iy < 18) return [];
  const x = Math.min(ix - 8, 28);
  const y = Math.min(iy * 0.35, iy - 13);
  return [[-x, y], [x, y]];
}

function capsule(x: number, y0: number, y1: number, r: number): THREE.Path {
  const path = new THREE.Path();
  const steps = 20;
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI * i / steps;
    const px = x + Math.cos(a) * r, py = y1 + Math.sin(a) * r;
    if (i) path.lineTo(px, py); else path.moveTo(px, py);
  }
  for (let i = 0; i <= steps; i++) {
    const a = Math.PI + Math.PI * i / steps;
    path.lineTo(x + Math.cos(a) * r, y0 + Math.sin(a) * r);
  }
  path.closePath();
  return path;
}

/* ------------------------------------------------------------------ battery */

const TRAY_WALL = 1.6;
const EAR_X = (battery: BatterySpec) => battery.trayW / 2 + 3.5;

/** Profile of (x, z) points extruded along y, centred on y = 0 (a single solid). */
function prismY(profile: number[][], length: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  profile.forEach(([x, z], i) => (i ? shape.lineTo(x, z) : shape.moveTo(x, z)));
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false });
  geometry.translate(0, 0, -length / 2);
  // source (X, Y, Z) → world (x, z, y)
  geometry.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0)));
  return geometry;
}

/** Box-side features that hold the battery tray, in world coordinates. */
function batteryBase(s: LampSettings, battery: BatterySpec): { add: THREE.BufferGeometry[]; cut: THREE.BufferGeometry[] } {
  const add: THREE.BufferGeometry[] = [], cut: THREE.BufferGeometry[] = [];
  const y0 = battery.offsetY;
  const place = (geometry: THREE.BufferGeometry, x: number, y: number, z: number) => { geometry.translate(x, y, z); return geometry; };
  if (s.batteryMount === 'screw') {
    // The ears of the tray lie on the floor; M2×4 screws bite into the floor.
    for (const side of [-1, 1]) {
      const pilot = new THREE.CylinderGeometry(0.85, 0.85, 3.2, 20);
      pilot.rotateX(Math.PI / 2);
      cut.push(place(pilot, side * EAR_X(battery), y0, FLOOR_T + 0.1 - 0.4));
    }
  }
  if (s.batteryMount === 'clip') {
    // Flexible posts with a lip that hold the tray down — one L-shaped solid per post.
    for (const side of [-1, 1]) {
      for (const dy of [-battery.trayL / 3, battery.trayL / 3]) {
        const x0 = side * (battery.trayW / 2 + 0.3);
        const top = FLOOR_T + battery.trayH + 1.4;
        const profile = [[x0, FLOOR_T - 0.4], [x0 + side * 2, FLOOR_T - 0.4], [x0 + side * 2, top], [x0 - side * 1.6, top], [x0 - side * 1.6, top - 1.2], [x0, top - 1.2]];
        add.push(place(prismY(profile, 7), 0, y0 + dy, 0));
      }
    }
  }
  if (s.batteryMount === 'slot') {
    // L-shaped rails: the tray slides in along y under the lips.
    for (const side of [-1, 1]) {
      const length = battery.trayL * 0.9;
      const x0 = side * (battery.trayW / 2 + 2.4);
      const profile = [[x0, FLOOR_T - 0.4], [x0 + side * 1.6, FLOOR_T - 0.4], [x0 + side * 1.6, FLOOR_T + 4.6], [x0 - side * 1.8, FLOOR_T + 4.6], [x0 - side * 1.8, FLOOR_T + 3.4], [x0, FLOOR_T + 3.4]];
      add.push(place(prismY(profile, length), 0, y0, 0));
    }
  }
  return { add, cut };
}

/** Battery tray (cells along y), centred on the origin; placed at the cable side of the box. */
export function buildBatteryTray(s: LampSettings, battery: BatterySpec): THREE.BufferGeometry {
  const gap = 0.7;
  const lug = s.batteryMount === 'screw' || s.batteryMount === 'clip';
  const length = battery.length + 2 * TRAY_WALL + (lug ? 8 : 0);
  const shape = new THREE.Shape();
  const hx = battery.trayW / 2, hy = battery.trayH / 2, r = 2;
  shape.moveTo(-hx + r, -hy);
  shape.lineTo(hx - r, -hy); shape.quadraticCurveTo(hx, -hy, hx, -hy + r);
  shape.lineTo(hx, hy - r); shape.quadraticCurveTo(hx, hy, hx - r, hy);
  shape.lineTo(-hx + r, hy); shape.quadraticCurveTo(-hx, hy, -hx, hy - r);
  shape.lineTo(-hx, -hy + r); shape.quadraticCurveTo(-hx, -hy, -hx + r, -hy);
  for (let i = 0; i < battery.count; i++) {
    const cx = -hx + gap + battery.d / 2 + i * (battery.d + gap);
    const hole = new THREE.Path();
    hole.absarc(cx, 0, battery.d / 2 + 0.3, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  const shells: THREE.BufferGeometry[] = [];
  const body = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false, curveSegments: 28 });
  body.rotateX(Math.PI / 2);
  body.translate(0, length / 2, 0);
  shells.push(body);
  if (s.batteryMount === 'screw') {
    for (const side of [-1, 1]) {
      const ear = new THREE.Shape();
      rectPath(ear, 3.5, 3.5);
      const hole = new THREE.Path();
      hole.absarc(0, 0, 1.3, 0, Math.PI * 2, true);
      ear.holes.push(hole);
      const geometry = new THREE.ExtrudeGeometry(ear, { depth: 2.4, bevelEnabled: false, curveSegments: 24 });
      geometry.translate(side * EAR_X(battery), 0, -hy);
      shells.push(geometry);
    }
  }
  if (s.batteryMount === 'slot') {
    for (const side of [-1, 1]) {
      const flange = new THREE.BoxGeometry(3.4, length * 0.9, 1.6);
      flange.translate(side * (hx + 1.0), 0, -hy + 0.8);
      shells.push(flange);
    }
  }
  return mergeShells(shells);
}

/* ---------------------------------------------------------------- box, lid */

const CELL = 4;

/** Points of the box outline (CCW), offset from the box surface, with a vertex at least every CELL mm. */
function ringPoints(s: LampSettings, offset: number): THREE.Vector2[] {
  const box = boxSize(s);
  if (s.shape === 'round') {
    const r = box.r + offset;
    return Array.from({ length: CURVE }, (_, i) => new THREE.Vector2(Math.cos(i / CURVE * Math.PI * 2) * r, Math.sin(i / CURVE * Math.PI * 2) * r));
  }
  const x = box.ax + offset, y = box.ay + offset;
  const corners = [new THREE.Vector2(-x, -y), new THREE.Vector2(x, -y), new THREE.Vector2(x, y), new THREE.Vector2(-x, y)];
  const points: THREE.Vector2[] = [];
  for (let i = 0; i < 4; i++) {
    const a = corners[i], b = corners[(i + 1) % 4];
    const steps = Math.max(1, Math.ceil(a.distanceTo(b) / CELL));
    for (let k = 0; k < steps; k++) points.push(a.clone().lerp(b, k / steps));
  }
  return points;
}

function keyholeRing(x: number, y: number): THREE.Vector2[] {
  const points = keyhole(x, y).getPoints(24);
  if (points.length > 1 && points[0].distanceTo(points[points.length - 1]) < 1e-6) points.pop();
  let area = 0;
  points.forEach((p, i) => { const q = points[(i + 1) % points.length]; area += p.x * q.y - q.x * p.y; });
  return area < 0 ? points.reverse() : points;
}

/**
 * The box without any boolean operation: outer wall, flat rim, inner wall, floor and keyhole
 * holes are built from shared ring vertices, so the shell is watertight. Walls are split into
 * small cells so that later cuts never meet a huge triangle.
 */
function cupGeometry(s: LampSettings): THREE.BufferGeometry {
  const outer = ringPoints(s, 0), inner = ringPoints(s, -WALL_T);
  const n = outer.length, m = inner.length, H = s.baseHeight;
  const holes = s.keyholes ? keyholePositions(s).map(([x, y]) => keyholeRing(x, y)) : [];
  const positions: number[] = [];
  const vertex = (p: THREE.Vector2, z: number) => { positions.push(p.x, p.y, z); return positions.length / 3 - 1; };
  const indices: number[] = [];
  const quad = (a: number, b: number, c: number, d: number) => indices.push(a, b, c, a, c, d);
  const levels = (from: number, to: number) => Math.max(1, Math.ceil((to - from) / CELL));

  // Outer wall, faces outwards.
  const outerRows: number[][] = [];
  const outerLevels = levels(0, H);
  for (let k = 0; k <= outerLevels; k++) outerRows.push(outer.map(p => vertex(p, H * k / outerLevels)));
  for (let k = 0; k < outerLevels; k++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    quad(outerRows[k][i], outerRows[k][j], outerRows[k + 1][j], outerRows[k + 1][i]);
  }
  const outerBottom = outerRows[0], outerTop = outerRows[outerLevels];

  // Inner wall, faces the axis.
  const innerRows: number[][] = [];
  const innerLevels = levels(FLOOR_T, H);
  for (let k = 0; k <= innerLevels; k++) innerRows.push(inner.map(p => vertex(p, H - (H - FLOOR_T) * k / innerLevels)));
  for (let k = 0; k < innerLevels; k++) for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    quad(innerRows[k][i], innerRows[k][j], innerRows[k + 1][j], innerRows[k + 1][i]);
  }
  const innerTop = innerRows[0], innerFloor = innerRows[innerLevels];

  // Keyhole walls (hole boundary faces into the hole) and their rings at z = 0 and z = FLOOR_T.
  const holeBottom: number[][] = [], holeTop: number[][] = [];
  holes.forEach(ring => {
    const bottom = ring.map(p => vertex(p, 0)), top = ring.map(p => vertex(p, FLOOR_T));
    holeBottom.push(bottom); holeTop.push(top);
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length;
      quad(top[i], top[j], bottom[j], bottom[i]);
    }
  });

  const planar = (contour: THREE.Vector2[], contourIds: number[], up: boolean, holeRings: THREE.Vector2[][], holeIds: number[][]) => {
    const all = [...contour, ...holeRings.flat()];
    const ids = [...contourIds, ...holeIds.flat()];
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, holeRings)) {
      const cross = (all[b].x - all[a].x) * (all[c].y - all[a].y) - (all[b].y - all[a].y) * (all[c].x - all[a].x);
      if ((cross > 0) === up) indices.push(ids[a], ids[b], ids[c]); else indices.push(ids[a], ids[c], ids[b]);
    }
  };
  planar(outer, outerBottom, false, holes, holeBottom);                       // underside, with keyholes
  planar(outer, outerTop, true, [[...inner].reverse()], [[...innerTop].reverse()]); // rim
  planar(inner, innerFloor, true, holes, holeTop);                             // floor, with keyholes
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  return geometry;
}

/** Floor-anchored support features inside the box so the LED stand never wobbles. */
function standAnchorFeatures(s: LampSettings): { add: THREE.BufferGeometry[]; cut: THREE.BufferGeometry[] } {
  const add: THREE.BufferGeometry[] = [];
  const cut: THREE.BufferGeometry[] = [];
  if (s.standAnchor === 'none') return { add, cut };

  if (s.standAnchor === 'floorScrew') {
    const pad = new THREE.CylinderGeometry(FLANGE_R + 2.2, FLANGE_R + 2.2, 3.8, 40);
    pad.rotateX(Math.PI / 2);
    pad.translate(0, 0, FLOOR_T + 1.5);
    add.push(pad);
    for (const sx of [-5.2, 5.2]) {
      const pilot = new THREE.CylinderGeometry(0.85, 0.85, 4.2, 20);
      pilot.rotateX(Math.PI / 2);
      pilot.translate(sx, 0, FLOOR_T + 1.8);
      cut.push(pilot);
    }
    // Center wire relief recess under the stand bore.
    const center = new THREE.CylinderGeometry(wireHoleRadius(s) + 0.3, wireHoleRadius(s) + 0.3, 4.4, 24);
    center.rotateX(Math.PI / 2);
    center.translate(0, 0, FLOOR_T + 1.6);
    cut.push(center);
    return { add, cut };
  }

  // Central socket cup on the box floor (`floorSocket` and `ribs`).
  const cupH = Math.min(10, Math.max(5, s.baseHeight - 7));
  const socketR = STAND_R + Math.max(0.1, s.clearance * 0.55);
  const outerR = socketR + 2.4;
  const cup = new THREE.CylinderGeometry(outerR, outerR + 0.6, cupH + 0.6, 40);
  cup.rotateX(Math.PI / 2);
  cup.translate(0, 0, FLOOR_T - 0.3 + (cupH + 0.6) / 2);
  add.push(cup);

  const bore = new THREE.CylinderGeometry(socketR, socketR, cupH + 1.0, 36);
  bore.rotateX(Math.PI / 2);
  bore.translate(0, 0, FLOOR_T + 1.0 + (cupH + 1.0) / 2);
  cut.push(bore);

  // Side wire slot exiting the floor socket toward the selected cable exit.
  const slotW = Math.max(2.4, s.wireHole + 0.6);
  const slotH = Math.min(cupH - 1.2, 4.2);
  const slot = new THREE.BoxGeometry(slotW, outerR + 3, slotH);
  const rotZ = s.wireExit === 'bottom' ? 0 : s.wireExit === 'left' ? -Math.PI / 2 : Math.PI / 2;
  slot.translate(0, -(outerR / 2 + 0.5), FLOOR_T + 1.0 + slotH / 2);
  slot.rotateZ(rotZ);
  cut.push(slot);

  if (s.standAnchor === 'ribs') {
    const box = boxSize(s);
    const ribH = Math.min(6.5, Math.max(3.5, s.baseHeight - 10));
    const ribT = 2.0;
    const dirs: [number, number][] = s.shape === 'round'
      ? [[1, 0], [-1, 0], [0, 1], [0, -1]]
      : [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [dx, dy] of dirs) {
      const span = s.shape === 'round'
        ? box.r - WALL_T + 0.5
        : (dx !== 0 ? box.ax - WALL_T + 0.5 : box.ay - WALL_T + 0.5);
      const ribLen = Math.max(4, span - outerR + 1.2);
      const rib = new THREE.BoxGeometry(dx !== 0 ? ribLen : ribT, dy !== 0 ? ribLen : ribT, ribH + 0.5);
      const mid = outerR - 0.6 + ribLen / 2;
      rib.translate(dx * mid, dy * mid, FLOOR_T - 0.25 + (ribH + 0.5) / 2);
      add.push(rib);
    }
  }
  return { add, cut };
}

/** Lid-to-box locking features (snap pockets, screw bosses, magnet bosses, or bayonet pins). */
function lidBaseFeatures(s: LampSettings): { add: THREE.BufferGeometry[]; cut: THREE.BufferGeometry[] } {
  const add: THREE.BufferGeometry[] = [];
  const cut: THREE.BufferGeometry[] = [];
  const fit = effectiveLidFit(s);
  if (fit === 'rim' || fit === 'glue') return { add, cut };

  const locks = lidLockPositions(s);
  if (fit === 'snap') {
    const depth = Math.min(1.1, Math.max(0.4, s.lidSnapDepth));
    const w = 8.4;
    for (const lock of locks) {
      // Pocket cut outward into the inner face of the box wall.
      const pocket = new THREE.BoxGeometry(depth + 0.9, w, 2.2);
      pocket.rotateZ(lock.angle);
      const px = lock.x + lock.nx * (s.clearance + (depth + 0.3) / 2 - 0.3);
      const py = lock.y + lock.ny * (s.clearance + (depth + 0.3) / 2 - 0.3);
      pocket.translate(px, py, s.baseHeight - 3.3);
      cut.push(pocket);
    }
  } else if (fit === 'screw') {
    const bossH = Math.min(9.5, s.baseHeight - FLOOR_T - 1.5);
    for (const lock of locks) {
      const boss = new THREE.CylinderGeometry(3.5, 3.5, bossH, 24);
      boss.rotateX(Math.PI / 2);
      boss.translate(lock.x, lock.y, s.baseHeight - bossH / 2);
      add.push(boss);
      const pilot = new THREE.CylinderGeometry(0.85, 0.85, Math.min(7.5, bossH - 1.0) + 0.8, 20);
      pilot.rotateX(Math.PI / 2);
      pilot.translate(lock.x, lock.y, s.baseHeight - Math.min(7.5, bossH - 1.0) / 2 + 0.4);
      cut.push(pilot);
    }
  } else if (fit === 'magnet') {
    const m = magnetSpec({ ...s, magnetDiameter: Math.min(6, s.magnetDiameter), magnetThickness: Math.min(2, s.magnetThickness) });
    const bossH = Math.max(4.5, m.pocketDepth + 2.2);
    for (const lock of locks) {
      const boss = new THREE.CylinderGeometry(m.pocketD / 2 + 1.5, m.pocketD / 2 + 1.5, bossH, 28);
      boss.rotateX(Math.PI / 2);
      boss.translate(lock.x, lock.y, s.baseHeight - bossH / 2);
      add.push(boss);
      const pocket = new THREE.CylinderGeometry(m.pocketD / 2, m.pocketD / 2, m.pocketDepth + 0.4, 28);
      pocket.rotateX(Math.PI / 2);
      pocket.translate(lock.x, lock.y, s.baseHeight - m.pocketDepth / 2 + 0.2);
      cut.push(pocket);
    }
  } else if (fit === 'bayonet') {
    for (const lock of locks) {
      const pin = new THREE.CylinderGeometry(1.1, 1.1, 2.2, 20);
      pin.rotateZ(Math.PI / 2);
      pin.rotateZ(lock.angle);
      pin.translate(lock.x - lock.nx * 0.2, lock.y - lock.ny * 0.2, s.baseHeight - 3.2);
      add.push(pin);
    }
  }
  return { add, cut };
}

/** Box mounted on the wall: floor with keyholes, walls, joint features, stand anchor, lid locks, strip ledges and cable notch. */
export function buildBase(s: LampSettings, ops: JointOps = jointOps(s)): THREE.BufferGeometry {
  let body = cupGeometry(s);
  const add = [...ops.box.add];
  const cut = [...ops.box.cut];
  const battery = batterySpec(s);
  if (battery) {
    const features = batteryBase(s, battery);
    add.push(...features.add);
    cut.push(...features.cut);
  }
  const anchor = standAnchorFeatures(s);
  add.push(...anchor.add);
  cut.push(...anchor.cut);
  const lidLocks = lidBaseFeatures(s);
  add.push(...lidLocks.add);
  cut.push(...lidLocks.cut);

  for (const part of add) {
    const next = union(body, part);
    body.dispose();
    part.dispose();
    body = next;
  }
  if (s.stripCircuit && s.stripLedge) {
    // Shelf for the separate bottom LED strip loop: keeps the ribbon parallel to the floor.
    const spec = stripCircuitSpec(s);
    const ledge = extrude(ring(s, -WALL_T + 0.35, -WALL_T - 0.8), 1.2, Math.max(FLOOR_T, spec.z0 - 1.25));
    const next = union(body, ledge);
    body.dispose();
    ledge.dispose();
    body = next;
  }
  if (s.lithophane && s.lithoLight === 'strip') {
    const layout = stripLayout(s);
    if (layout.hasLedge) {
      // Inner perimeter shelf for gluing the LED strip straight along the inside walls of the box.
      const ledge = extrude(ring(s, -WALL_T + 0.35, -WALL_T - layout.ledgeDepth), layout.ledgeZ1 - layout.ledgeZ0, layout.ledgeZ0);
      const next = union(body, ledge);
      body.dispose();
      ledge.dispose();
      body = next;
    }
  }
  for (const cutter of cut) {
    const next = subtract(body, cutter);
    body.dispose();
    cutter.dispose();
    body = next;
  }
  return mergeShells([repairMesh(body)]);
}

/**
 * Lid locking features in lid print orientation (z=0 outer top face, +Z pointing into the box)
 * OR in lithophane world orientation (invertedZ = true).
 */
function lidRimLockFeatures(s: LampSettings, plateZ: number, intoBoxSign: 1 | -1, flipY: boolean): { add: THREE.BufferGeometry[]; cut: THREE.BufferGeometry[] } {
  const add: THREE.BufferGeometry[] = [];
  const cut: THREE.BufferGeometry[] = [];
  const fit = effectiveLidFit(s);
  if (fit === 'rim' || fit === 'glue') return { add, cut };

  const locks = lidLockPositions(s);
  const rimH = lidRimHeight(s);
  if (fit === 'snap') {
    const depth = Math.min(1.1, Math.max(0.4, s.lidSnapDepth));
    for (const lock of locks) {
      const ly = flipY ? -lock.y : lock.y;
      const ny = flipY ? -lock.ny : lock.ny;
      const angle = Math.atan2(ny, lock.nx);
      // Outward snap bump hugging the rim tip.
      const hook = new THREE.BoxGeometry(depth + 0.5, 6.8, 1.7);
      hook.rotateZ(angle);
      hook.translate(lock.x + lock.nx * (depth / 2 - 0.15), ly + ny * (depth / 2 - 0.15), plateZ + intoBoxSign * (rimH - 1.7));
      add.push(hook);
      // Stress-relief vertical slits flanking the snap bump so the rim tab flexes cleanly.
      for (const side of [-1, 1]) {
        const tx = -ny * side * 4.4, ty = lock.nx * side * 4.4;
        const slit = new THREE.BoxGeometry(RIM_W + 2.4, 0.9, rimH - 0.4);
        slit.rotateZ(angle);
        slit.translate(lock.x + tx - lock.nx * (RIM_W / 2), ly + ty - ny * (RIM_W / 2), plateZ + intoBoxSign * (rimH / 2 + 0.5));
        cut.push(slit);
      }
    }
  } else if (fit === 'screw') {
    for (const lock of locks) {
      const ly = flipY ? -lock.y : lock.y;
      const hole = new THREE.CylinderGeometry(SCREW_HOLE / 2, SCREW_HOLE / 2, 10, 24);
      hole.rotateX(Math.PI / 2);
      hole.translate(lock.x, ly, plateZ);
      cut.push(hole);
      const head = new THREE.CylinderGeometry(SCREW_HEAD / 2, SCREW_HEAD / 2, 1.4, 24);
      head.rotateX(Math.PI / 2);
      head.translate(lock.x, ly, intoBoxSign === 1 ? 0.3 : plateZ + 0.6);
      cut.push(head);
    }
  } else if (fit === 'magnet') {
    const m = magnetSpec({ ...s, magnetDiameter: Math.min(6, s.magnetDiameter), magnetThickness: Math.min(2, s.magnetThickness) });
    const bossH = m.pocketDepth + 1.1;
    for (const lock of locks) {
      const ly = flipY ? -lock.y : lock.y;
      const boss = new THREE.CylinderGeometry(m.pocketD / 2 + 1.2, m.pocketD / 2 + 1.2, bossH, 28);
      boss.rotateX(Math.PI / 2);
      boss.translate(lock.x, ly, plateZ + intoBoxSign * (bossH / 2 - 0.2));
      add.push(boss);
      const pocket = new THREE.CylinderGeometry(m.pocketD / 2, m.pocketD / 2, m.pocketDepth + 0.4, 28);
      pocket.rotateX(Math.PI / 2);
      pocket.translate(lock.x, ly, plateZ + intoBoxSign * (bossH - m.pocketDepth / 2));
      cut.push(pocket);
    }
  } else if (fit === 'bayonet' && s.shape === 'round') {
    for (const lock of locks) {
      const ly = flipY ? -lock.y : lock.y;
      const ny = flipY ? -lock.ny : lock.ny;
      const angle = Math.atan2(ny, lock.nx);
      const slotZ = plateZ + intoBoxSign * 3.2;
      // Vertical entry slot open at the rim tip.
      const vert = new THREE.BoxGeometry(2.6, 2.5, 4.0);
      vert.rotateZ(angle);
      vert.translate(lock.x - lock.nx * 0.4, ly - ny * 0.4, plateZ + intoBoxSign * (rimH - 1.5));
      cut.push(vert);
      // Circumferential locking slot.
      const horiz = new THREE.BoxGeometry(2.6, 7.5, 2.5);
      horiz.rotateZ(angle);
      const tx = -ny * 2.5, ty = lock.nx * 2.5;
      horiz.translate(lock.x - lock.nx * 0.4 + tx, ly - ny * 0.4 + ty, slotZ);
      cut.push(horiz);
    }
  }
  return { add, cut };
}

/** Lid in print orientation: plate on the bed, the press-fit rim pointing up. */
export function buildLid(s: LampSettings): THREE.BufferGeometry {
  const plate = outline(s, -0.1);
  const hole = new THREE.Path();
  hole.absarc(0, 0, lidHoleRadius(s), 0, Math.PI * 2, true);
  plate.holes.push(hole);
  const shells = [extrude(plate, LID_T)];
  if (lidHasRim(s)) {
    const outer = -WALL_T - s.clearance;
    shells.push(extrude(ring(s, outer, outer - RIM_W), lidRimHeight(s) + 0.05, LID_T - 0.05));
  }
  const locks = lidRimLockFeatures(s, LID_T, 1, true);
  let body = shells.length > 1 ? union(shells[0], shells[1]) : mergeShells(shells);
  if (shells.length > 1) shells.forEach(sh => sh.dispose());
  for (const addMesh of locks.add) {
    const next = union(body, addMesh);
    body.dispose();
    addMesh.dispose();
    body = next;
  }
  for (const cutMesh of locks.cut) {
    const next = subtract(body, cutMesh);
    body.dispose();
    cutMesh.dispose();
    body = next;
  }
  return mergeShells([repairMesh(body)]);
}

/** Hollow LED stand, anchored to the box floor when standAnchor !== 'none', with mountJoint at its top tip. */
export function buildStand(s: LampSettings): THREE.BufferGeometry {
  const start = standStart(s);
  const top = standTopZ(s);
  const length = Math.max(8, top - start);
  const wireR = wireHoleRadius(s);
  const isThreaded = s.mountJoint === 'thread';
  const thread = isThreaded ? mountThreadSpec(s) : null;
  const threadLen = thread ? Math.min(thread.length, Math.max(2.6, length - 4)) : 0;
  const smoothTop = isThreaded ? length - threadLen : length;

  // Build lower body with optional floorScrew flange and lid collar when anchored to floor.
  const pts: [number, number][] = [[wireR, 0]];
  if (s.standAnchor === 'floorScrew') {
    pts.push([FLANGE_R + 1.4, 0], [FLANGE_R + 1.4, 2.2], [STAND_R, 2.2]);
  } else if (s.standAnchor === 'none' && s.standFit === 'press') {
    pts.push([FLANGE_R, 0], [FLANGE_R, FLANGE_T], [STAND_R, FLANGE_T]);
  } else {
    pts.push([STAND_R, 0]);
  }

  // Under-lid flange ring when the stand runs continuously down to the floor anchor.
  const collarZ0 = s.baseHeight - FLANGE_T - start;
  const collarZ1 = s.baseHeight - start;
  if (s.standAnchor !== 'none' && s.standFit === 'press' && collarZ0 > 3 && collarZ1 < smoothTop - 1) {
    pts.push([STAND_R, collarZ0], [FLANGE_R, collarZ0], [FLANGE_R, collarZ1], [STAND_R, collarZ1]);
  }

  pts.push([STAND_R, smoothTop], [wireR, smoothTop], [wireR, 0]);
  const shaftRaw = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 40);
  shaftRaw.rotateX(Math.PI / 2);
  let stand = mergeShells([shaftRaw]);

  // Screw-in tip (`mountJoint === 'thread'`).
  if (thread && threadLen > 2) {
    const tip = buildThreadedStandTube(smoothTop - 0.15, length, wireR, thread.minorR, thread.depth, thread.pitch, 48, 8);
    stand = union(stand, tip);
    tip.dispose();
  }

  // Floor-screw M2 mounting holes in bottom foot flange.
  if (s.standAnchor === 'floorScrew') {
    const holes: THREE.BufferGeometry[] = [];
    for (const sx of [-5.2, 5.2]) {
      const h = new THREE.CylinderGeometry(SCREW_HOLE / 2, SCREW_HOLE / 2, 4.0, 20);
      h.rotateX(Math.PI / 2);
      h.translate(sx, 0, 1.1);
      holes.push(h);
    }
    const c = concat(holes);
    stand = subtract(stand, c);
    c.dispose(); holes.forEach(g => g.dispose());
  }

  // Bayonet pins or pin cross-hole near the upper tip.
  if (s.mountJoint === 'bayonet') {
    const pinZ = Math.max(smoothTop - Math.min(mountSocketDepth(s) * 0.6, 3.0), 4);
    const pins: THREE.BufferGeometry[] = [];
    for (const dir of [-1, 1]) {
      const p = new THREE.CylinderGeometry(0.75, 0.75, 1.8, 18);
      p.rotateZ(Math.PI / 2);
      p.translate(dir * (STAND_R + 0.3), 0, pinZ);
      pins.push(p);
    }
    const c = concat(pins);
    stand = union(stand, c);
    c.dispose(); pins.forEach(g => g.dispose());
  } else if (s.mountJoint === 'pin') {
    const pinZ = Math.max(smoothTop - Math.max(1.6, mountSocketDepth(s) * 0.48), 4);
    const hole = new THREE.CylinderGeometry(s.mountPinDiameter / 2, s.mountPinDiameter / 2, STAND_R * 2 + 4, 24);
    hole.rotateZ(Math.PI / 2);
    hole.translate(0, 0, pinZ);
    stand = subtract(stand, hole);
    hole.dispose();
  }

  return mergeShells([repairMesh(stand)]);
}

/* -------------------------------------------------------------- lithophane */

/** Uniform CCW perimeter samples that always hit exact corners on rectangular lids. */
function lidPerimeter(half: { x: number; y: number; round: boolean }, targetSegments: number): [number, number][] {
  if (half.round) {
    return Array.from({ length: targetSegments }, (_, i) => {
      const a = (i / targetSegments) * Math.PI * 2;
      return [Math.cos(a) * half.x, Math.sin(a) * half.x];
    });
  }
  const perim = 4 * (half.x + half.y);
  const nx = Math.max(12, Math.round((targetSegments * (2 * half.x)) / perim));
  const ny = Math.max(12, Math.round((targetSegments * (2 * half.y)) / perim));
  const pts: [number, number][] = [];
  for (let i = 0; i < nx; i++) pts.push([-half.x + (2 * half.x * i) / nx, -half.y]);
  for (let i = 0; i < ny; i++) pts.push([half.x, -half.y + (2 * half.y * i) / ny]);
  for (let i = 0; i < nx; i++) pts.push([half.x - (2 * half.x * i) / nx, half.y]);
  for (let i = 0; i < ny; i++) pts.push([-half.x, half.y - (2 * half.y * i) / ny]);
  return pts;
}

/** Lithophane lid with relief on the inner or outer face. The seating rim is part of the same closed mesh. */
export function buildLithophane(s: LampSettings, source: LithoSource | null): THREE.BufferGeometry {
  const half = lidHalf(s);
  const holeRadius = lidHoleRadius(s);
  const front = lithoRange(s).maxT;
  const outer = lidPerimeter(half, s.lithoSmooth ? 320 : 144);
  const segments = outer.length;
  const inner = outer.map(([ox, oy]): [number, number] => {
    const len = Math.hypot(ox, oy) || 1;
    return [(ox / len) * holeRadius, (oy / len) * holeRadius];
  });
  const rings: [number, number][][] = [inner];
  const append = (end: [number, number][], steps: number) => {
    const start = rings[rings.length - 1];
    for (let i = 1; i <= steps; i++) {
      rings.push(start.map(([x, y], k): [number, number] => {
        const f = i / steps;
        return [x + (end[k][0] - x) * f, y + (end[k][1] - y) * f];
      }));
    }
  };
  let rim = -1;
  const lithoRimH = lidRimHeight(s);
  if (lidHasRim(s)) {
    const inset = WALL_T + s.clearance - 0.25;
    const outlineAt = (d: number) => outer.map(([x, y]): [number, number] => {
      const k = half.round ? (half.x - d) / half.x : 1 / Math.max(Math.abs(x) / (half.x - d), Math.abs(y) / (half.y - d));
      return [k * x, k * y];
    });
    append(outlineAt(inset + RIM_W), s.lithoSmooth ? 112 : 43);
    rim = rings.length - 1;
    append(outlineAt(inset), 1);
    append(outer, 6);
  } else append(outer, s.lithoSmooth ? 120 : 50);

  const map = lithoMap(s, source, half.x, half.y);
  const reliefOutside = s.lithoSide === 'outer';
  const positions: number[] = [], index: number[] = [];
  for (const ring of rings) for (const [x, y] of ring) {
    positions.push(x, y, reliefOutside ? lithoThicknessAt(s, map, x, y, half, holeRadius) : front);
  }
  const offset = positions.length / 3;
  for (const ring of rings) for (const [x, y] of ring) {
    positions.push(x, y, reliefOutside ? 0 : Math.max(0, front - lithoThicknessAt(s, map, x, y, half, holeRadius)));
  }
  const drop = positions.length / 3;
  if (rim >= 0) {
    for (const ring of [rings[rim], rings[rim + 1]]) for (const [x, y] of ring) positions.push(x, y, -lithoRimH);
  }
  const at = (r: number, k: number) => r * segments + (k % segments);
  for (let r = 0; r < rings.length - 1; r++) {
    for (let k = 0; k < segments; k++) {
      const a = at(r, k), b = at(r, k + 1), c = at(r + 1, k + 1), d = at(r + 1, k);
      index.push(a, d, c, a, c, b);
      const back = r === rim ? drop - rim * segments : offset;
      index.push(back + a, back + b, back + c, back + a, back + c, back + d);
    }
  }
  // Inner bore and outer skirt close the watertight shell.
  for (let k = 0; k < segments; k++) {
    const a = at(0, k), b = at(0, k + 1);
    index.push(a, b, offset + b, a, offset + b, offset + a);
    const a2 = at(rings.length - 1, k), b2 = at(rings.length - 1, k + 1);
    index.push(a2, offset + a2, offset + b2, a2, offset + b2, b2);
    if (rim >= 0) {
      const next = (k + 1) % segments;
      const i = offset + at(rim, k), j = offset + at(rim, k + 1);
      index.push(i, j, drop + next, i, drop + next, drop + k);
      const o = offset + at(rim + 1, k), p = offset + at(rim + 1, k + 1);
      index.push(o, drop + segments + k, drop + segments + next, o, drop + segments + next, p);
    }
  }
  let geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const locks = lidRimLockFeatures(s, 0, -1, false);
  if (locks.add.length || locks.cut.length) {
    if (locks.add.length) {
      geometry = union(geometry, concat(locks.add));
      locks.add.forEach(g => g.dispose());
    }
    if (locks.cut.length) {
      geometry = subtract(geometry, concat(locks.cut));
      locks.cut.forEach(g => g.dispose());
    }
    geometry = mergeShells([repairMesh(geometry)]);
  }
  return geometry;
}

export function lithophaneSize(s: LampSettings): [number, number, number] {
  const half = lidHalf(s);
  const { maxT } = lithoRange(s);
  return [half.x * 2, half.y * 2, lidRimHeight(s) + maxT];
}

/* -------------------------------------------------------- light carrier */

/**
 * Plate that lies on the floor of the box and holds individual 5 mm LEDs facing up toward the
 * lithophane lid. Not needed for LED-strip mode (the strip glues directly to the inner contour of the box).
 */
export function buildLightCarrier(s: LampSettings): THREE.BufferGeometry {
  const plateT = 1.6;
  const plate = outline(s, -(WALL_T + 0.5));
  if (s.keyholes) for (const [x, y] of keyholePositions(s)) plate.holes.push(capsule(x, y, y + 7, 4.7));
  const shells: THREE.BufferGeometry[] = [extrude(plate, plateT)];
  const tip = lightTipHeight(s);
  const plateTop = FLOOR_T + plateT;
  // A 5 mm LED dome stands 2.2 mm proud of its socket.
  const height = Math.max(2, tip - 2.2 - plateTop);
  for (const led of pointLedSources(s)) {
    const socket = new THREE.Shape();
    socket.absarc(0, 0, 3.4, 0, Math.PI * 2, false);
    const bore = new THREE.Path();
    bore.absarc(0, 0, 2.65, 0, Math.PI * 2, true);
    socket.holes.push(bore);
    const geometry = extrude(socket, height + 0.05, plateT - 0.05);
    geometry.translate(led.x, led.y, 0);
    shells.push(geometry);
  }
  return mergeShells(shells);
}
