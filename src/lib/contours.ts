import type { ContourPoint } from './fonts';

/** Separable Gaussian blur of a scalar field (edges are clamped). */
export function blurField(field: Float32Array, width: number, height: number, sigma: number): Float32Array {
  if (sigma <= 0.05) return field;
  const radius = Math.max(1, Math.ceil(sigma * 3));
  const kernel = new Float32Array(radius * 2 + 1);
  let sum = 0;
  for (let i = -radius; i <= radius; i++) {
    const value = Math.exp(-(i * i) / (2 * sigma * sigma));
    kernel[i + radius] = value;
    sum += value;
  }
  for (let i = 0; i < kernel.length; i++) kernel[i] /= sum;

  const temp = new Float32Array(field.length);
  const out = new Float32Array(field.length);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) {
        const xx = x + k < 0 ? 0 : x + k >= width ? width - 1 : x + k;
        acc += field[row + xx] * kernel[k + radius];
      }
      temp[row + x] = acc;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let acc = 0;
      for (let k = -radius; k <= radius; k++) {
        const yy = y + k < 0 ? 0 : y + k >= height ? height - 1 : y + k;
        acc += temp[yy * width + x] * kernel[k + radius];
      }
      out[y * width + x] = acc;
    }
  }
  return out;
}

/**
 * Marching squares with linear interpolation: produces smooth closed iso-contours
 * of `field` at `level` (in grid coordinates, y down). Values outside the grid are
 * treated as `outside`, so every contour is closed.
 */
export function marchingSquares(field: Float32Array, width: number, height: number, level = 0.5, outside = -1e6, exactBoundary = false): ContourPoint[][] {
  const columns = width + 2;
  const inGrid = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height;
  const value = (x: number, y: number) => (inGrid(x, y) ? field[y * width + x] : outside);
  const points = new Map<number, ContourPoint>();
  const segA: number[] = [];
  const segB: number[] = [];

  // Keeping points slightly away from grid vertices prevents separate contours from touching.
  const lerp = (a: number, b: number) => {
    const t = (level - a) / (b - a);
    return t < 0.02 ? 0.02 : t > 0.98 ? 0.98 : t;
  };
  const point = (id: number, x0: number, y0: number, x1: number, y1: number, a: number, b: number) => {
    if (!points.has(id)) {
      let t: number;
      // With exactBoundary the contour runs exactly along the outermost grid vertices,
      // so neighbouring strips share identical boundary points.
      if (exactBoundary && !inGrid(x0, y0)) t = 1;
      else if (exactBoundary && !inGrid(x1, y1)) t = 0;
      else t = lerp(a, b);
      points.set(id, { x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t });
    }
    return id;
  };
  const horizontal = (x: number, y: number) => ((y + 1) * columns + (x + 1)) * 2;
  const vertical = (x: number, y: number) => ((y + 1) * columns + (x + 1)) * 2 + 1;

  for (let y = -1; y < height; y++) {
    for (let x = -1; x < width; x++) {
      const tl = value(x, y), tr = value(x + 1, y), br = value(x + 1, y + 1), bl = value(x, y + 1);
      const code = (tl > level ? 8 : 0) | (tr > level ? 4 : 0) | (br > level ? 2 : 0) | (bl > level ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const T = () => point(horizontal(x, y), x, y, x + 1, y, tl, tr);
      const B = () => point(horizontal(x, y + 1), x, y + 1, x + 1, y + 1, bl, br);
      const L = () => point(vertical(x, y), x, y, x, y + 1, tl, bl);
      const R = () => point(vertical(x + 1, y), x + 1, y, x + 1, y + 1, tr, br);
      const add = (a: number, b: number) => { segA.push(a); segB.push(b); };
      const centerInside = (tl + tr + br + bl) / 4 > level;
      switch (code) {
        case 1: add(L(), B()); break;
        case 2: add(B(), R()); break;
        case 3: add(L(), R()); break;
        case 4: add(T(), R()); break;
        case 5: if (centerInside) { add(T(), L()); add(B(), R()); } else { add(T(), R()); add(L(), B()); } break;
        case 6: add(T(), B()); break;
        case 7: add(T(), L()); break;
        case 8: add(T(), L()); break;
        case 9: add(T(), B()); break;
        case 10: if (centerInside) { add(T(), R()); add(L(), B()); } else { add(T(), L()); add(B(), R()); } break;
        case 11: add(T(), R()); break;
        case 12: add(L(), R()); break;
        case 13: add(B(), R()); break;
        case 14: add(L(), B()); break;
      }
    }
  }

  const count = segA.length;
  const first = new Map<number, number>();
  const second = new Map<number, number>();
  for (let i = 0; i < count; i++) {
    for (const edge of [segA[i], segB[i]]) {
      if (first.has(edge)) second.set(edge, i);
      else first.set(edge, i);
    }
  }
  const used = new Uint8Array(count);
  const loops: ContourPoint[][] = [];
  for (let start = 0; start < count; start++) {
    if (used[start]) continue;
    used[start] = 1;
    const startEdge = segA[start];
    let edge = segB[start];
    let current = start;
    const loop: ContourPoint[] = [points.get(startEdge)!];
    let guard = 0;
    while (edge !== startEdge && guard++ <= count) {
      loop.push(points.get(edge)!);
      const a = first.get(edge);
      const next = a === current ? second.get(edge) : a;
      if (next === undefined || used[next]) break;
      used[next] = 1;
      edge = segA[next] === edge ? segB[next] : segA[next];
      current = next;
    }
    if (edge === startEdge && loop.length >= 3) loops.push(loop);
  }
  return loops;
}

export function polygonArea(contour: ContourPoint[]): number {
  let area = 0;
  for (let i = 0; i < contour.length; i++) {
    const a = contour[i];
    const b = contour[(i + 1) % contour.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

function simplifyOpen<T extends ContourPoint>(points: T[], tolerance: number): T[] {
  if (points.length <= 2) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  const limit = tolerance * tolerance;
  while (stack.length) {
    const [start, end] = stack.pop()!;
    const a = points[start], b = points[end];
    const dx = b.x - a.x, dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    let index = -1, maxDistance = limit;
    for (let i = start + 1; i < end; i++) {
      const p = points[i];
      let distance: number;
      if (lengthSquared === 0) distance = (p.x - a.x) ** 2 + (p.y - a.y) ** 2;
      else {
        const cross = (p.x - a.x) * dy - (p.y - a.y) * dx;
        distance = cross * cross / lengthSquared;
      }
      if (distance > maxDistance) { maxDistance = distance; index = i; }
    }
    if (index !== -1) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Ramer–Douglas–Peucker simplification for a closed contour. Locked points are always kept. */
export function simplifyClosed<T extends ContourPoint>(points: T[], tolerance: number, locked?: (point: T) => boolean): T[] {
  if (points.length <= 3 || tolerance <= 0) return points;
  if (locked) {
    const anchors: number[] = [];
    points.forEach((point, index) => { if (locked(point)) anchors.push(index); });
    if (anchors.length === points.length) return points;
    if (anchors.length) {
      const result: T[] = [];
      for (let k = 0; k < anchors.length; k++) {
        const start = anchors[k];
        const end = anchors[(k + 1) % anchors.length];
        const chain: T[] = [];
        for (let i = start; ; i = (i + 1) % points.length) {
          chain.push(points[i]);
          if (i === end && chain.length > 1) break;
          if (anchors.length === 1 && chain.length > points.length) break;
        }
        const simplified = simplifyOpen(chain, tolerance);
        result.push(...simplified.slice(0, -1));
      }
      return result.length >= 3 ? result : points;
    }
  }
  if (points.length <= 8) return points;
  let far = 0, best = -1;
  for (let i = 1; i < points.length; i++) {
    const distance = (points[i].x - points[0].x) ** 2 + (points[i].y - points[0].y) ** 2;
    if (distance > best) { best = distance; far = i; }
  }
  const firstHalf = simplifyOpen(points.slice(0, far + 1), tolerance);
  const secondHalf = simplifyOpen([...points.slice(far), points[0]], tolerance);
  const result = [...firstHalf.slice(0, -1), ...secondHalf.slice(0, -1)];
  return result.length >= 3 ? result : points;
}
