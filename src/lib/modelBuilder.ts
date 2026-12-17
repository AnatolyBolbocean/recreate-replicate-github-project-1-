import earcut from 'earcut';
import type { ContourPoint } from './fonts';

export type ContourShape = ContourPoint[][];

function signedArea(contour: ContourPoint[]): number {
  let area = 0;
  for (let i = 0; i < contour.length; i++) {
    const a = contour[i];
    const b = contour[(i + 1) % contour.length];
    area += a.x * b.y - b.x * a.y;
  }
  return area / 2;
}

function contains(contour: ContourPoint[], point: ContourPoint): boolean {
  let inside = false;
  for (let i = 0, j = contour.length - 1; i < contour.length; j = i++) {
    const a = contour[i];
    const b = contour[j];
    if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Assign holes to their immediate parent, retaining islands inside holes. */
export function groupContours(contours: ContourPoint[][]): ContourShape[] {
  const records = contours.map(contour => {
    const points: ContourPoint[] = [];
    for (const point of contour) {
      const last = points[points.length - 1];
      if (!last || Math.hypot(point.x - last.x, point.y - last.y) > 1e-7) points.push(point);
    }
    if (points.length > 1 && Math.hypot(points[0].x - points[points.length - 1].x, points[0].y - points[points.length - 1].y) < 1e-7) points.pop();
    const area = signedArea(points);
    const xs = points.map(point => point.x);
    const ys = points.map(point => point.y);
    return { points, area, size: Math.abs(area), parent: -1, depth: 0,
      minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  }).filter(record => record.points.length >= 3 && record.size > 0.0001).sort((a, b) => b.size - a.size);

  for (let i = 0; i < records.length; i++) {
    const child = records[i];
    let smallestParent = Infinity;
    for (let j = 0; j < i; j++) {
      const candidate = records[j];
      if (candidate.size >= smallestParent || candidate.minX > child.minX || candidate.maxX < child.maxX || candidate.minY > child.minY || candidate.maxY < child.maxY) continue;
      if (contains(candidate.points, child.points[0])) {
        child.parent = j;
        smallestParent = candidate.size;
      }
    }
    if (child.parent !== -1) child.depth = records[child.parent].depth + 1;
  }

  const shapes: ContourShape[] = [];
  const shapeByRecord = new Map<number, ContourShape>();
  records.forEach((record, index) => {
    if (record.depth % 2 === 0) {
      const outer = record.area > 0 ? record.points : [...record.points].reverse();
      const shape: ContourShape = [outer];
      shapes.push(shape);
      shapeByRecord.set(index, shape);
    } else {
      const shape = shapeByRecord.get(record.parent);
      if (shape) shape.push(record.area < 0 ? record.points : [...record.points].reverse());
    }
  });
  return shapes;
}

export function splitFaceJunctions(flat: number[], holes: number[], contours: ContourShape): number[] {
  const triangles = earcut(flat, holes, 2);
  const edgeKey = (a: number, b: number) => a < b ? `${a}:${b}` : `${b}:${a}`;
  const boundary = new Set<string>();
  let start = 0;
  for (const contour of contours) {
    for (let i = 0; i < contour.length; i++) boundary.add(edgeKey(start + i, start + (i + 1) % contour.length));
    start += contour.length;
  }
  const edges = new Map<string, { a: number; b: number; count: number }>();
  for (let i = 0; i < triangles.length; i += 3) {
    for (const [a, b] of [[triangles[i], triangles[i + 1]], [triangles[i + 1], triangles[i + 2]], [triangles[i + 2], triangles[i]]]) {
      const key = edgeKey(a, b);
      const edge = edges.get(key);
      if (edge) edge.count++;
      else edges.set(key, { a: Math.min(a, b), b: Math.max(a, b), count: 1 });
    }
  }
  const splits = new Map<string, number[]>();
  const vertexCount = flat.length / 2;
  for (const [key, edge] of edges) {
    if (edge.count !== 1 || boundary.has(key)) continue;
    const ax = flat[edge.a * 2], ay = flat[edge.a * 2 + 1];
    const dx = flat[edge.b * 2] - ax, dy = flat[edge.b * 2 + 1] - ay;
    const lengthSquared = dx * dx + dy * dy;
    if (!lengthSquared) continue;
    const points: { index: number; t: number }[] = [];
    for (let index = 0; index < vertexCount; index++) {
      if (index === edge.a || index === edge.b) continue;
      const px = flat[index * 2] - ax, py = flat[index * 2 + 1] - ay;
      const t = (px * dx + py * dy) / lengthSquared;
      if (t > 1e-8 && t < 1 - 1e-8 && Math.abs(px * dy - py * dx) < Math.sqrt(lengthSquared) * 1e-7) points.push({ index, t });
    }
    points.sort((a, b) => a.t - b.t);
    const unique = points.filter((point, index) => index === 0 || point.t - points[index - 1].t > 1e-8).map(point => point.index);
    if (unique.length) splits.set(key, unique);
  }
  if (!splits.size) return triangles;

  const between = (a: number, b: number) => {
    const points = splits.get(edgeKey(a, b)) ?? [];
    return a < b ? points : [...points].reverse();
  };
  const result: number[] = [];
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = [triangles[i], triangles[i + 1], triangles[i + 2]];
    const perimeter = [a, ...between(a, b), b, ...between(b, c), c, ...between(c, a)];
    if (perimeter.length === 3) {
      result.push(a, b, c);
      continue;
    }
    const center = flat.length / 2;
    flat.push((flat[a * 2] + flat[b * 2] + flat[c * 2]) / 3, (flat[a * 2 + 1] + flat[b * 2 + 1] + flat[c * 2 + 1]) / 3);
    for (let j = 0; j < perimeter.length; j++) result.push(center, perimeter[j], perimeter[(j + 1) % perimeter.length]);
  }
  return result;
}