import * as THREE from 'three';
import { ADDITION, Brush, Evaluator, INTERSECTION, SUBTRACTION } from 'three-bvh-csg';

const evaluator = new Evaluator();
evaluator.useGroups = false;
evaluator.attributes = ['position'];
// Constrained triangulation avoids slivers where a fastener cut crosses a cylindrical seam.
Object.assign(evaluator, { useCDTClipping: true });

function toBrush(source: THREE.BufferGeometry): Brush {
  const geometry = source.clone();
  for (const name of Object.keys(geometry.attributes)) if (name !== 'position') geometry.deleteAttribute(name);
  geometry.clearGroups();
  const brush = new Brush(geometry);
  brush.updateMatrixWorld(true);
  return brush;
}

function run(a: THREE.BufferGeometry, b: THREE.BufferGeometry, operation: number): THREE.BufferGeometry {
  const first = toBrush(a);
  const second = toBrush(b);
  const result = evaluator.evaluate(first, second, operation);
  const geometry = result.geometry;
  first.geometry.dispose();
  second.geometry.dispose();
  return geometry;
}

/** Concatenates disjoint closed shells into one geometry (positions only, non-indexed). */
export function concat(geometries: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const arrays = geometries.map(geometry => {
    const plain = geometry.index ? geometry.toNonIndexed() : geometry;
    const array = Float32Array.from(plain.getAttribute('position').array as ArrayLike<number>);
    if (plain !== geometry) plain.dispose();
    return array;
  });
  const merged = new Float32Array(arrays.reduce((sum, array) => sum + array.length, 0));
  let offset = 0;
  for (const array of arrays) { merged.set(array, offset); offset += array.length; }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(merged, 3));
  return geometry;
}

// Each result is repaired right away: the next operation classifies triangles by ray casting,
// which goes wrong on meshes that still have T-junction gaps.
export const union = (a: THREE.BufferGeometry, b: THREE.BufferGeometry) => repairMesh(run(a, b, ADDITION));
export const subtract = (a: THREE.BufferGeometry, b: THREE.BufferGeometry) => repairMesh(run(a, b, SUBTRACTION));
export const intersect = (a: THREE.BufferGeometry, b: THREE.BufferGeometry) => run(a, b, INTERSECTION);

/** Signed volume of a closed triangle mesh, mm³. */
export function volume(geometry: THREE.BufferGeometry): number {
  const position = geometry.getAttribute('position');
  const index = geometry.index;
  const count = index ? index.count : position.count;
  let total = 0;
  const v = (i: number) => (index ? index.getX(i) : i);
  for (let i = 0; i < count; i += 3) {
    const a = v(i), b = v(i + 1), c = v(i + 2);
    const ax = position.getX(a), ay = position.getY(a), az = position.getZ(a);
    const bx = position.getX(b), by = position.getY(b), bz = position.getZ(b);
    const cx = position.getX(c), cy = position.getY(c), cz = position.getZ(c);
    total += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
  }
  return total;
}

/** Applies a matrix; mirroring matrices flip triangle winding so the solid stays outward-facing. */
export function transformed(source: THREE.BufferGeometry, matrix: THREE.Matrix4): THREE.BufferGeometry {
  const geometry = source.clone();
  geometry.applyMatrix4(matrix);
  if (matrix.determinant() < 0) {
    if (geometry.index) {
      const index = geometry.index;
      for (let i = 0; i < index.count; i += 3) {
        const b = index.getX(i + 1), c = index.getX(i + 2);
        index.setX(i + 1, c);
        index.setX(i + 2, b);
      }
      index.needsUpdate = true;
    } else {
      const position = geometry.getAttribute('position');
      for (let i = 0; i < position.count; i += 3) {
        const x = position.getX(i + 1), y = position.getY(i + 1), z = position.getZ(i + 1);
        position.setXYZ(i + 1, position.getX(i + 2), position.getY(i + 2), position.getZ(i + 2));
        position.setXYZ(i + 2, x, y, z);
      }
      position.needsUpdate = true;
    }
  }
  return geometry;
}

/**
 * Boolean results contain T-junctions: a long edge on one side meets two short edges on the
 * other. This welds near-identical vertices, then splits the long edges at the vertices that
 * lie on them, so every edge is shared by exactly two triangles (watertight, STL-ready).
 */
export function repairMesh(source: THREE.BufferGeometry, tolerance = 2e-3): THREE.BufferGeometry {
  const position = source.getAttribute('position');
  const index = source.index;
  const corners = index ? index.count : position.count;
  const raw = new Float64Array(corners * 3);
  for (let i = 0; i < corners; i++) {
    const v = index ? index.getX(i) : i;
    raw[i * 3] = position.getX(v); raw[i * 3 + 1] = position.getY(v); raw[i * 3 + 2] = position.getZ(v);
  }

  // 1. Weld: cluster points within the tolerance (sweep along x).
  const order = Array.from({ length: corners }, (_, i) => i).sort((a, b) => raw[a * 3] - raw[b * 3]);
  const canon = new Int32Array(corners).fill(-1);
  const xs: number[] = [], ys: number[] = [], zs: number[] = [];
  const unique = new Int32Array(corners);
  for (let oi = 0; oi < order.length; oi++) {
    const i = order[oi];
    if (canon[i] >= 0) continue;
    const id = xs.length;
    xs.push(raw[i * 3]); ys.push(raw[i * 3 + 1]); zs.push(raw[i * 3 + 2]);
    canon[i] = id;
    for (let oj = oi + 1; oj < order.length; oj++) {
      const j = order[oj];
      if (raw[j * 3] - raw[i * 3] > tolerance) break;
      if (canon[j] < 0 && Math.abs(raw[j * 3 + 1] - raw[i * 3 + 1]) <= tolerance && Math.abs(raw[j * 3 + 2] - raw[i * 3 + 2]) <= tolerance) canon[j] = id;
    }
  }
  for (let i = 0; i < corners; i++) unique[i] = canon[i];
  let triangles: number[] = [];
  const seen = new Map<string, number>();
  for (let i = 0; i < corners; i += 3) {
    const a = unique[i], b = unique[i + 1], c = unique[i + 2];
    if (a === b || b === c || a === c) continue;
    // Coincident triangles: the same one twice is redundant, opposite ones cancel (an internal membrane).
    const sorted = [a, b, c].sort((p, q) => p - q);
    const key = sorted.join(',');
    const rotations = [[a, b, c], [b, c, a], [c, a, b]];
    const signature = rotations.map(r => r.join(',')).sort()[0];
    const previous = seen.get(key);
    if (previous !== undefined) {
      const first = [triangles[previous], triangles[previous + 1], triangles[previous + 2]];
      const sameWinding = [[first[0], first[1], first[2]], [first[1], first[2], first[0]], [first[2], first[0], first[1]]].some(r => r.join(',') === signature || r.join(',') === [a, b, c].join(','));
      if (!sameWinding) { triangles[previous] = triangles[previous + 1] = triangles[previous + 2] = -1; }
      continue;
    }
    seen.set(key, triangles.length);
    triangles.push(a, b, c);
  }
  triangles = triangles.filter((_, i) => triangles[i - (i % 3)] !== -1);

  // 2. Split edges at the vertices that lie on them.
  const edgeKey = (a: number, b: number) => (a < b ? a * 4194304 + b : b * 4194304 + a);
  for (let pass = 0; pass < 5; pass++) {
    const usage = new Map<number, number>();
    for (let i = 0; i < triangles.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const key = edgeKey(triangles[i + k], triangles[i + (k + 1) % 3]);
        usage.set(key, (usage.get(key) ?? 0) + 1);
      }
    }
    const loose: [number, number][] = [];
    const candidates = new Set<number>();
    for (let i = 0; i < triangles.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const a = triangles[i + k], b = triangles[i + (k + 1) % 3];
        if (usage.get(edgeKey(a, b)) === 1) { loose.push([a, b]); candidates.add(a); candidates.add(b); }
      }
    }
    if (!loose.length) break;
    const cell = 2;
    const gridKey = (x: number, y: number, z: number) => ((Math.floor(x / cell) + 256) * 512 + (Math.floor(y / cell) + 256)) * 512 + (Math.floor(z / cell) + 256);
    const grid = new Map<number, number[]>();
    for (const v of candidates) {
      const key = gridKey(xs[v], ys[v], zs[v]);
      const list = grid.get(key);
      if (list) list.push(v); else grid.set(key, [v]);
    }
    const splits = new Map<number, number[]>();
    for (const [a, b] of loose) {
      const ax = xs[a], ay = ys[a], az = zs[a];
      const dx = xs[b] - ax, dy = ys[b] - ay, dz = zs[b] - az;
      const lengthSquared = dx * dx + dy * dy + dz * dz;
      if (lengthSquared < 1e-12) continue;
      const found: [number, number][] = [];
      const x0 = Math.min(ax, xs[b]) - tolerance * 4, x1 = Math.max(ax, xs[b]) + tolerance * 4;
      const y0 = Math.min(ay, ys[b]) - tolerance * 4, y1 = Math.max(ay, ys[b]) + tolerance * 4;
      const z0 = Math.min(az, zs[b]) - tolerance * 4, z1 = Math.max(az, zs[b]) + tolerance * 4;
      for (let cx = Math.floor(x0 / cell); cx <= Math.floor(x1 / cell); cx++) {
        for (let cy = Math.floor(y0 / cell); cy <= Math.floor(y1 / cell); cy++) {
          for (let cz = Math.floor(z0 / cell); cz <= Math.floor(z1 / cell); cz++) {
            const list = grid.get(((cx + 256) * 512 + (cy + 256)) * 512 + (cz + 256));
            if (!list) continue;
            for (const v of list) {
              if (v === a || v === b) continue;
              const px = xs[v] - ax, py = ys[v] - ay, pz = zs[v] - az;
              const t = (px * dx + py * dy + pz * dz) / lengthSquared;
              if (t <= 1e-6 || t >= 1 - 1e-6) continue;
              const ex = px - dx * t, ey = py - dy * t, ez = pz - dz * t;
              if (ex * ex + ey * ey + ez * ez <= (tolerance * 3) ** 2) found.push([t, v]);
            }
          }
        }
      }
      if (found.length) {
        found.sort((p, q) => p[0] - q[0]);
        // Stored from the smaller to the larger vertex id, whatever the direction of this triangle edge.
        const ids = found.map(entry => entry[1]);
        splits.set(edgeKey(a, b), a < b ? ids : ids.reverse());
      }
    }
    if (!splits.size) break;
    const next: number[] = [];
    const along = (a: number, b: number) => {
      const list = splits.get(edgeKey(a, b));
      if (!list) return [];
      return a < b ? list : [...list].reverse();
    };
    for (let i = 0; i < triangles.length; i += 3) {
      const a = triangles[i], b = triangles[i + 1], c = triangles[i + 2];
      const ab = along(a, b), bc = along(b, c), ca = along(c, a);
      if (!ab.length && !bc.length && !ca.length) { next.push(a, b, c); continue; }
      const perimeter = [a, ...ab, b, ...bc, c, ...ca];
      if ((ab.length ? 1 : 0) + (bc.length ? 1 : 0) + (ca.length ? 1 : 0) === 1) {
        // A single split edge: fan from the opposite corner (no degenerate triangles).
        const apex = ab.length ? c : bc.length ? a : b;
        const start = perimeter.indexOf(apex);
        const ring = [...perimeter.slice(start + 1), ...perimeter.slice(0, start)];
        for (let k = 0; k + 1 < ring.length; k++) next.push(apex, ring[k], ring[k + 1]);
        continue;
      }
      const center = xs.length;
      xs.push((xs[a] + xs[b] + xs[c]) / 3); ys.push((ys[a] + ys[b] + ys[c]) / 3); zs.push((zs[a] + zs[b] + zs[c]) / 3);
      for (let k = 0; k < perimeter.length; k++) next.push(center, perimeter[k], perimeter[(k + 1) % perimeter.length]);
    }
    triangles = next;
  }

  const positions = new Float32Array(xs.length * 3);
  for (let i = 0; i < xs.length; i++) { positions[i * 3] = xs[i]; positions[i * 3 + 1] = ys[i]; positions[i * 3 + 2] = zs[i]; }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(triangles);
  return geometry;
}
