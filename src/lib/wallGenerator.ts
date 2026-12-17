import * as THREE from 'three';
import type { ContourPoint, TextContours } from './fonts';
import { groupContours, splitFaceJunctions, type ContourShape } from './modelBuilder';
import { componentsOf } from './photo';
import { applyBrushStrokes, grayscalePreview, type BrushStroke } from './brush';
import { marchingSquares, polygonArea, simplifyClosed } from './contours';
import { concat, repairMesh, subtract, union } from './csg';
import { buildCornerParts, jointOps, type CornerPart, type PartOps } from './joints';
import { buildMountParts, type MountPart } from './lightMounts';
import { buildColorPlates, disposeColorPlates, renderColorLitho, type ColorPlate } from './colorLitho';
import { buildBase, buildBatteryTray, buildLid, buildLightCarrier, buildLithophane, buildStand, lithophaneSize, mergeShells } from './parts';
import { lidHalf, prepareLithoSource, renderLithoMaps, type LithoSource } from './litho';

export type { LithoSource } from './litho';
import {
  BAYONET_TRAVEL, DIGIT_ASPECT, DIGIT_POLYGONS, PIN_R, SCREW_HOLE, SNAP, assemblyMarks, batterySpec,
  cableNotchHeight, cornerJointBand, fasteners, innerBottom, innerRatio, magnetSpec, panelFlipped, panelSpecs, projectToWall, snapProfile,
  type BatterySpec, type LampSettings, type PanelSpec, type Side,
} from './lampTypes';

export type { LampSettings } from './lampTypes';

export interface Pattern {
  width: number;
  height: number;
  /** Anti-aliased coverage of the silhouette, 0..1. */
  coverage: Float32Array;
  preview: string;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

export interface PatternOptions {
  /** Raster map resolution in pixels on its longest side. */
  resolution?: number;
  fillRule?: CanvasFillRule;
  invert?: boolean;
  outline?: boolean;
  lineWidth?: number;
}

export interface LampPanel {
  spec: PanelSpec;
  side: Side;
  title: string;
  width: number;
  height: number;
  gridWidth: number;
  gridHeight: number;
  mask: Uint8Array;
  shapes: ContourShape[];
  preview: string;
  geometry: THREE.BufferGeometry;
  floatingPieces: number;
}

export interface LampDesign {
  settings: LampSettings;
  panels: LampPanel[];
  base: THREE.BufferGeometry;
  lid: THREE.BufferGeometry;
  stand: THREE.BufferGeometry;
  mountParts: MountPart[];
  cornerParts: CornerPart[];
  battery: THREE.BufferGeometry | null;
  batteryInfo: BatterySpec | null;
  litho: THREE.BufferGeometry | null;
  lithoSize: [number, number, number] | null;
  carrier: THREE.BufferGeometry | null;
  /** Grayscale backlit appearance of the lithophane lid (transparent outside the lid). */
  lithoCanvas: HTMLCanvasElement | null;
  lithoThicknessCanvas: HTMLCanvasElement | null;
  lithoArea: { x: number; y: number; round: boolean } | null;
  /** Full-colour CMY lithophane: filter plates and the physically mixed preview. */
  colorPlates: ColorPlate[];
  lithoColorCanvas: HTMLCanvasElement | null;
  /** Shadow coverage on the wall (alpha channel), centred on the lamp. */
  shadowCanvas: HTMLCanvasElement;
  wallSize: number;
  shadowHeight: number;
  fidelity: number;
}

interface PanelPoint extends ContourPoint {
  gx: number;
  /** Strip boundary column for points lying exactly on an internal seam of the tube. */
  seam?: number;
}

interface Grid {
  gw: number;
  gh: number;
  du: number;
  dz: number;
  uStart: number;
  width: number;
  height: number;
  periodic: boolean;
}

const SHADOW_COLOR = '#1b1816';
const clamp = (value: number, min: number, max: number) => (value < min ? min : value > max ? max : value);

/** Renders vector contours into an anti-aliased coverage map. */
export function rasterizePattern(raw: TextContours, options: PatternOptions = {}): Pattern {
  let { minX, minY, maxX, maxY } = raw.bounds;
  if (maxX - minX <= 0 || maxY - minY <= 0) throw new Error('В изображении не найдено тёмных областей. Измените порог или инвертируйте цвета.');
  const stroke = options.outline ? Math.max(0.5, options.lineWidth ?? 3) * 1.2 : 0;
  const pad = options.invert ? 0.08 * Math.max(maxX - minX, maxY - minY) : stroke / 2;
  minX -= pad; minY -= pad; maxX += pad; maxY += pad;
  const width = maxX - minX, height = maxY - minY;
  const scale = (options.resolution ?? 1200) / Math.max(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(16, Math.round(width * scale));
  canvas.height = Math.max(16, Math.round(height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Не удалось обработать изображение.');
  const sx = canvas.width / width, sy = canvas.height / height;
  context.setTransform(sx, 0, 0, -sy, -minX * sx, maxY * sy);
  context.fillStyle = SHADOW_COLOR;
  context.strokeStyle = SHADOW_COLOR;
  if (options.invert) {
    context.fillRect(minX, minY, width, height);
    context.globalCompositeOperation = 'destination-out';
  }
  context.beginPath();
  for (const contour of raw.contours) {
    contour.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y));
    context.closePath();
  }
  if (options.outline) {
    context.lineWidth = stroke;
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.stroke();
  } else {
    context.fill(options.fillRule ?? 'evenodd');
  }
  context.globalCompositeOperation = 'source-over';
  const data = context.getImageData(0, 0, canvas.width, canvas.height).data;
  const coverage = new Float32Array(canvas.width * canvas.height);
  for (let i = 0; i < coverage.length; i++) coverage[i] = data[i * 4 + 3] / 255;

  const previewScale = Math.min(1, 720 / Math.max(canvas.width, canvas.height));
  const preview = document.createElement('canvas');
  preview.width = Math.round(canvas.width * previewScale);
  preview.height = Math.round(canvas.height * previewScale);
  const previewContext = preview.getContext('2d')!;
  previewContext.fillStyle = '#f4eee3';
  previewContext.fillRect(0, 0, preview.width, preview.height);
  previewContext.imageSmoothingQuality = 'high';
  previewContext.drawImage(canvas, 0, 0, preview.width, preview.height);
  return { width: canvas.width, height: canvas.height, coverage, preview: preview.toDataURL(), bounds: { minX, minY, maxX, maxY } };
}

/** Apply the same brush pipeline to rasterized text, retaining editable vector contours. */
export function brushPattern(pattern: Pattern, strokes: BrushStroke[]) {
  const { width, height, bounds } = pattern;
  const alpha = new Float32Array(width * height).fill(1);
  const gray = new Float32Array(pattern.coverage.length);
  for (let i = 0; i < gray.length; i++) gray[i] = 255 * (1 - pattern.coverage[i]);
  const basePreview = grayscalePreview(gray, alpha, width, height);
  if (!strokes.length) return { pattern, contours: null, basePreview, grayPreview: basePreview };
  const edited = applyBrushStrokes(gray, width, height, strokes, alpha);
  const coverage = new Float32Array(edited.length);
  for (let i = 0; i < edited.length; i++) coverage[i] = 1 - edited[i] / 255;
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#f4eee3'; context.fillRect(0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height);
  for (let i = 0; i < coverage.length; i++) {
    const a = coverage[i];
    pixels.data[i * 4] = 244 * (1 - a) + 27 * a;
    pixels.data[i * 4 + 1] = 238 * (1 - a) + 24 * a;
    pixels.data[i * 4 + 2] = 227 * (1 - a) + 22 * a;
  }
  context.putImageData(pixels, 0, 0);
  const contours = marchingSquares(coverage, width, height, 0.5, -1e6)
    .map(loop => simplifyClosed(loop, 0.25))
    .filter(loop => loop.length >= 3)
    .map(loop => loop.map(p => ({
      x: bounds.minX + p.x / (width - 1) * (bounds.maxX - bounds.minX),
      y: bounds.maxY - p.y / (height - 1) * (bounds.maxY - bounds.minY),
    })));
  return {
    pattern: { ...pattern, coverage, preview: canvas.toDataURL() },
    contours: { contours, bounds } as TextContours,
    basePreview,
    grayPreview: grayscalePreview(edited, alpha, width, height),
  };
}

/** Bilinear sample of the target shadow at wall point (x, y), in 0..1. */
export function samplePattern(pattern: Pattern, settings: LampSettings, x: number, y: number): number {
  const angle = settings.rotation * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const dx = x - settings.shiftX, dy = y - settings.shiftY;
  const localX = dx * cos + dy * sin;
  const localY = -dx * sin + dy * cos;
  const shadowHeight = settings.shadowWidth * pattern.height / pattern.width;
  const fx = (localX / settings.shadowWidth + 0.5) * pattern.width - 0.5;
  const fy = (0.5 - localY / shadowHeight) * pattern.height - 0.5;
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  if (x0 < -1 || y0 < -1 || x0 >= pattern.width || y0 >= pattern.height) return 0;
  const tx = fx - x0, ty = fy - y0;
  const { width, height, coverage } = pattern;
  const at = (px: number, py: number) => (px < 0 || py < 0 || px >= width || py >= height ? 0 : coverage[py * width + px]);
  return (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
}

const gridU = (g: Grid, x: number) => (x === g.gw - 1 ? g.uStart + g.width : g.uStart + x * g.du);
const gridZ = (g: Grid, y: number) => g.height - y * g.dz;

function solidMask(field: Float32Array): Uint8Array {
  const mask = new Uint8Array(field.length);
  for (let i = 0; i < field.length; i++) mask[i] = field[i] > 0.5 ? 1 : 0;
  return mask;
}

/**
 * Adds (solid) or removes material in a rectangle using a signed distance, so the
 * contour lands exactly on the rectangle edges instead of on grid steps.
 */
function applyRect(field: Float32Array, g: Grid, u0: number, u1: number, z0: number, z1: number, solid: boolean) {
  const offsets = g.periodic ? [-g.width, 0, g.width] : [0];
  for (const offset of offsets) {
    const a = u0 + offset, b = u1 + offset;
    const xMin = Math.max(0, Math.floor((a - g.uStart) / g.du) - 2);
    const xMax = Math.min(g.gw - 1, Math.ceil((b - g.uStart) / g.du) + 2);
    const yMin = Math.max(0, Math.floor((g.height - z1) / g.dz) - 2);
    const yMax = Math.min(g.gh - 1, Math.ceil((g.height - z0) / g.dz) + 2);
    if (xMin > xMax || yMin > yMax) continue;
    for (let y = yMin; y <= yMax; y++) {
      const z = gridZ(g, y);
      for (let x = xMin; x <= xMax; x++) {
        const u = gridU(g, x);
        const d = Math.max((a - u) / g.du, (u - b) / g.du, (z0 - z) / g.dz, (z - z1) / g.dz);
        const i = y * g.gw + x;
        field[i] = solid ? Math.max(field[i], 0.5 - d) : Math.min(field[i], 0.5 + d);
      }
    }
  }
}

/** The first and last tube columns are the same physical line. */
function syncSeam(field: Float32Array, g: Grid) {
  for (let y = 0; y < g.gh; y++) {
    const first = y * g.gw, last = first + g.gw - 1;
    const value = Math.max(field[first], field[last]);
    field[first] = value;
    field[last] = value;
  }
}

/** Approximate distance to existing plastic. Padding keeps this continuous at the cylinder seam. */
function reinforceContours(field: Float32Array, g: Grid, amount: number) {
  if (amount <= 0) return;
  const period = g.periodic ? g.gw - 1 : g.gw;
  const pad = g.periodic ? Math.ceil(amount / g.du) + 2 : 0;
  const w = period + pad * 2, h = g.gh;
  const distance = new Float32Array(w * h);
  const edge = Math.min(g.du, g.dz);
  const diag = Math.hypot(g.du, g.dz);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sample = field[y * g.gw + ((x - pad + period) % period)];
      distance[y * w + x] = sample > 0.5 ? Math.min(0, 0.5 - sample) * edge : Infinity;
    }
  }
  const sweep = (direction: 1 | -1) => {
    const y0 = direction === 1 ? 0 : h - 1, x0 = direction === 1 ? 0 : w - 1;
    for (let y = y0; y >= 0 && y < h; y += direction) {
      const prevY = y - direction;
      for (let x = x0; x >= 0 && x < w; x += direction) {
        const i = y * w + x, prevX = x - direction;
        let best = distance[i];
        if (prevX >= 0 && prevX < w) best = Math.min(best, distance[y * w + prevX] + g.du);
        if (prevY >= 0 && prevY < h) {
          best = Math.min(best, distance[prevY * w + x] + g.dz);
          if (x > 0) best = Math.min(best, distance[prevY * w + x - 1] + diag);
          if (x + 1 < w) best = Math.min(best, distance[prevY * w + x + 1] + diag);
        }
        distance[i] = best;
      }
    }
  };
  sweep(1);
  sweep(-1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < g.gw; x++) {
      const i = y * g.gw + x;
      field[i] = Math.max(field[i], 0.5 + (amount - distance[y * w + pad + (x % period)]) / edge);
    }
  }
}

function buildPanelField(spec: PanelSpec, pattern: Pattern, s: LampSettings) {
  const sampleBudget = s.largeShadow ? (s.largeShadowQuality === 'high' ? 900000 : 520000) : 420000;
  const maxDetail = s.largeShadow && s.largeShadowQuality === 'high' ? 5.8 : 5;
  const pxPerMm = clamp(Math.sqrt(sampleBudget / (spec.width * s.panelHeight)), 2.5, maxDetail);
  const gw = Math.round(spec.width * pxPerMm) + 1;
  const gh = Math.round(s.panelHeight * pxPerMm) + 1;
  const g: Grid = { gw, gh, du: spec.width / (gw - 1), dz: s.panelHeight / (gh - 1), uStart: spec.uStart, width: spec.width, height: s.panelHeight, periodic: spec.periodic };
  const band = Math.min(s.panelHeight - 2.5, s.baseHeight + s.panelBaseBand);

  // Each grid vertex asks the picture which wall point its light ray reaches.
  const field = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) {
    const z = gridZ(g, y);
    for (let x = 0; x < gw; x++) {
      if (z <= band) { field[y * gw + x] = 1; continue; }
      const [wx, wy] = projectToWall(spec, s, gridU(g, x), z);
      field[y * gw + x] = samplePattern(pattern, s, wx, wy);
    }
  }
  if (spec.periodic) syncSeam(field, g);

  const vertexArea = g.du * g.dz;
  const minIsland = Math.ceil(1.5 / vertexArea);
  const minHole = Math.ceil(0.4 / vertexArea);

  // Remove specks and pinholes that cannot be printed.
  let mask = solidMask(field);
  for (const component of componentsOf(mask, gw, gh)) {
    if (component.pixels.length < minIsland && component.bottomY < gh - 1) for (const pixel of component.pixels) field[pixel] = 0;
  }
  mask = solidMask(field);
  const background = new Uint8Array(mask.length);
  for (let i = 0; i < mask.length; i++) background[i] = mask[i] ? 0 : 1;
  for (const component of componentsOf(background, gw, gh)) {
    if (component.pixels.length >= minHole) continue;
    const touchesBorder = component.pixels.some(pixel => {
      const x = pixel % gw, y = Math.floor(pixel / gw);
      return x === 0 || y === 0 || x === gw - 1 || y === gh - 1;
    });
    if (!touchesBorder) for (const pixel of component.pixels) field[pixel] = 1;
  }

  reinforceContours(field, g, s.webBoost);

  // Overlap both ends of each bridge with its neighbours instead of only touching the edges.
  mask = solidMask(field);
  const floating = componentsOf(mask, gw, gh).filter(component => component.bottomY < gh - 1);
  if (s.connect) {
    for (const component of floating) {
      let stop = gh - 1;
      for (let row = component.bottomY + 1; row < gh; row++) {
        if (mask[row * gw + component.bottomX]) { stop = row; break; }
      }
      const uc = gridU(g, component.bottomX);
      const half = s.bridgeWidth / 2;
      const overlap = Math.max(g.dz, Math.min(1, half * 0.65));
      applyRect(field, g, uc - half, uc + half, gridZ(g, stop) - overlap, gridZ(g, component.bottomY) + overlap, true);
    }
  }

  if (!spec.periodic && s.cornerGap > 0) {
    const half = spec.width / 2;
    applyRect(field, g, half - s.cornerGap, half + 5, -5, s.panelHeight + 5, false);
    applyRect(field, g, -half - 5, -half + s.cornerGap, -5, s.panelHeight + 5, false);
  }
  if (spec.periodic) syncSeam(field, g);
  return { field, grid: g, floating: floating.length };
}

function traceShapes(field: Float32Array, g: Grid): ContourShape[] {
  const tolerance = 0.03;
  if (!g.periodic) {
    const contours: PanelPoint[][] = [];
    for (const loop of marchingSquares(field, g.gw, g.gh, 0.5, -1e6, true)) {
      const points = simplifyClosed(loop.map(p => ({ x: gridU(g, p.x), y: gridZ(g, p.y), gx: p.x })), tolerance);
      if (points.length >= 3 && Math.abs(polygonArea(points)) > 0.05) contours.push(points);
    }
    return groupContours(contours);
  }

  // The tube is triangulated in narrow strips so every triangle hugs the cylinder.
  const shapes: ContourShape[] = [];
  const stripColumns = Math.max(4, Math.round(3 / g.du));
  for (let c0 = 0; c0 < g.gw - 1; c0 += stripColumns) {
    const c1 = Math.min(g.gw - 1, c0 + stripColumns);
    const stripWidth = c1 - c0 + 1;
    const strip = new Float32Array(stripWidth * g.gh);
    for (let y = 0; y < g.gh; y++) for (let x = 0; x < stripWidth; x++) strip[y * stripWidth + x] = field[y * g.gw + c0 + x];
    const contours: PanelPoint[][] = [];
    for (const loop of marchingSquares(strip, stripWidth, g.gh, 0.5, -1e6, true)) {
      const points = loop.map(p => {
        const gx = p.x + c0;
        const seam = p.x === 0 ? c0 : p.x === stripWidth - 1 ? c1 : undefined;
        return { x: gridU(g, gx), y: gridZ(g, p.y), gx, seam } as PanelPoint;
      }).filter((point, i, chain) => {
        if (point.seam === undefined) return true;
        const prev = chain[(i + chain.length - 1) % chain.length], next = chain[(i + 1) % chain.length];
        // Only seam endpoints are needed; each adjacent strip traces the same interval.
        return prev.seam !== point.seam || next.seam !== point.seam || (point.y - prev.y) * (next.y - point.y) <= 0;
      });
      const simplified = simplifyClosed(points, tolerance, point => point.seam !== undefined);
      const locked = simplified.some(point => point.seam !== undefined);
      if (simplified.length >= 3 && (locked || Math.abs(polygonArea(simplified)) > 0.05)) contours.push(simplified);
    }
    shapes.push(...groupContours(contours));
  }
  return splitTubeSeams(shapes, g.gw - 1);
}

const wrapColumn = (column: number, last: number) => column === last ? 0 : column;

/** Neighbouring strips can meet over only part of a seam edge. Split at both sets of endpoints. */
function splitTubeSeams(shapes: ContourShape[], last: number): ContourShape[] {
  const heights = new Map<number, Set<number>>();
  for (const shape of shapes) for (const contour of shape) {
    for (const point of contour as PanelPoint[]) {
      if (point.seam === undefined) continue;
      const column = wrapColumn(point.seam, last);
      const list = heights.get(column) ?? new Set<number>();
      list.add(point.y);
      heights.set(column, list);
    }
  }
  const sorted = new Map([...heights].map(([column, list]) => [column, [...list].sort((a, b) => a - b)]));
  return shapes.map(shape => shape.map(contour => {
    const result: PanelPoint[] = [];
    for (let i = 0; i < contour.length; i++) {
      const a = contour[i] as PanelPoint, b = contour[(i + 1) % contour.length] as PanelPoint;
      result.push(a);
      if (a.seam === undefined || a.seam !== b.seam) continue;
      const min = Math.min(a.y, b.y), max = Math.max(a.y, b.y);
      const splits = sorted.get(wrapColumn(a.seam, last))!.filter(y => y > min + 1e-6 && y < max - 1e-6);
      for (const y of a.y < b.y ? splits : splits.reverse()) result.push({ ...a, y });
    }
    return result;
  }));
}

function panelGeometry(shapes: ContourShape[], spec: PanelSpec, s: LampSettings, g: Grid): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const ratio = innerRatio(spec, s);
  const H = s.lightHeight;
  const R = spec.radius;
  const flipped = !spec.periodic && panelFlipped(spec.side);
  // Mirrored rect panels reverse the local x axis so the exported flat piece matches the
  // outside view; the same flip makes the non-periodic winding match the periodic one.
  const frontWinding = spec.periodic || flipped;
  const seamKey = (a: PanelPoint, b: PanelPoint) => a.seam !== undefined && a.seam === b.seam
    ? `${wrapColumn(a.seam, g.gw - 1)}:${Math.round(Math.min(a.y, b.y) * 1e5)}:${Math.round(Math.max(a.y, b.y) * 1e5)}`
    : null;
  const seamUses = new Map<string, number>();
  if (spec.periodic) for (const shape of shapes) for (const contour of shape) {
    contour.forEach((a, i) => {
      const key = seamKey(a as PanelPoint, contour[(i + 1) % contour.length] as PanelPoint);
      if (key !== null) seamUses.set(key, (seamUses.get(key) ?? 0) + 1);
    });
  }
  const angleOf = (u: number, gx?: number) => {
    if (gx !== undefined && Number.isInteger(gx)) return gx === g.gw - 1 ? 0 : 2 * Math.PI * gx / (g.gw - 1);
    return u / R;
  };
  for (const shape of shapes) {
    const flat: number[] = [];
    const holes: number[] = [];
    const meta: PanelPoint[] = [];
    for (const [index, contour] of shape.entries()) {
      if (index) holes.push(meta.length);
      for (const point of contour) { flat.push(point.x, point.y); meta.push(point as PanelPoint); }
    }
    const count = meta.length;
    const triangles = splitFaceJunctions(flat, holes, shape);
    const faceCount = flat.length / 2;
    const offset = positions.length / 3;
    // Outer face, then inner face shifted along the light rays (crisp shadow edges).
    for (const inner of [false, true]) {
      for (let i = 0; i < faceCount; i++) {
        const u = flat[i * 2], z = flat[i * 2 + 1];
        const k = inner ? ratio : 1;
        const zz = inner ? H + (z - H) * ratio : z;
        if (spec.periodic) {
          const a = angleOf(u, i < count ? meta[i].gx : undefined);
          positions.push(R * k * Math.cos(a), R * k * Math.sin(a), zz);
        } else {
          const ux = flipped ? -u : u;
          positions.push(ux * k, zz, inner ? s.thickness : 0);
        }
      }
    }
    for (let i = 0; i < triangles.length; i += 3) {
      const a = offset + triangles[i], b = offset + triangles[i + 1], c = offset + triangles[i + 2];
      if (frontWinding) indices.push(a, b, c, a + faceCount, c + faceCount, b + faceCount);
      else indices.push(a, c, b, a + faceCount, b + faceCount, c + faceCount);
    }
    let contourOffset = 0;
    for (const contour of shape) {
      for (let i = 0; i < contour.length; i++) {
        const next = (i + 1) % contour.length;
        const p = contour[i] as PanelPoint, q = contour[next] as PanelPoint;
        // Cap only exposed strip ends; where both sides contain material there is no boundary.
        const seam = spec.periodic ? seamKey(p, q) : null;
        if (seam !== null && seamUses.get(seam) === 2) continue;
        const a = offset + contourOffset + i, b = offset + contourOffset + next;
        if (frontWinding) indices.push(a, a + faceCount, b + faceCount, a, b + faceCount, b);
        else indices.push(a, b, b + faceCount, a, b + faceCount, a + faceCount);
      }
      contourOffset += contour.length;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function panelPreview(shapes: ContourShape[], spec: PanelSpec, s: LampSettings): string {
  const height = s.panelHeight;
  const scale = Math.min(4, 760 / Math.max(spec.width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(spec.width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d')!;
  const flipped = !spec.periodic && panelFlipped(spec.side);
  context.fillStyle = '#efe9de';
  context.fillRect(0, 0, canvas.width, canvas.height);
  if (flipped) context.setTransform(-scale, 0, 0, -scale, (spec.uStart + spec.width) * scale, canvas.height);
  else context.setTransform(scale, 0, 0, -scale, -spec.uStart * scale, canvas.height);
  context.beginPath();
  for (const shape of shapes) for (const contour of shape) {
    contour.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y));
    context.closePath();
  }
  context.fillStyle = '#1e201d';
  context.fill('nonzero');

  // Show actual joint cuts, blind pockets and hooks along the solid base band.
  const c = s.clearance;
  const bottom = innerBottom(spec, s);
  const m = magnetSpec(s);
  for (const f of fasteners(s)) {
    if (f.spec.side !== spec.side) continue;
    const u = spec.periodic ? f.along * spec.radius : f.along;
    if (f.kind === 'snap') {
      const { tongue, slit, hook, jawInner, jawWidth } = SNAP;
      const p = snapProfile(spec, s);
      const halfT = tongue / 2;
      context.fillStyle = '#efe9de';
      context.fillRect(u - halfT, 0, tongue, p.access);
      context.fillRect(u - halfT - slit, 0, slit, p.root);
      context.fillRect(u + halfT, 0, slit, p.root);
      if (!spec.periodic) {
        const outer = jawInner + jawWidth + p.play;
        context.fillRect(u + halfT, 0, outer - halfT, p.notchTop);
        context.fillRect(u - outer, 0, outer - halfT, p.notchTop);
      }
      // Mark the raised inward hook on the flexible tongue.
      context.fillStyle = '#d8b47c';
      context.fillRect(u - hook / 2, p.entry, hook, p.lock - p.entry);
    } else if (f.kind === 'magnet') {
      context.beginPath();
      context.arc(u, f.z, m.pocketD / 2, 0, Math.PI * 2);
      context.fillStyle = 'rgba(216, 180, 124, 0.35)';
      context.fill();
      context.lineWidth = 0.6;
      context.strokeStyle = '#e2bd83';
      context.stroke();
    } else if (f.kind === 'screw') {
      context.beginPath();
      context.arc(u, f.z, SCREW_HOLE / 2, 0, Math.PI * 2);
      context.fillStyle = '#efe9de';
      context.fill();
    } else if (f.kind === 'dovetail') {
      context.fillStyle = 'rgba(216, 180, 124, 0.5)';
      context.fillRect(u - 2.6, bottom + 0.4, 5.2, s.baseHeight - 0.8 - (bottom + 0.4));
    } else if (f.kind === 'pin') {
      const half = PIN_R + c;
      context.fillStyle = 'rgba(239, 233, 222, 0.55)';
      context.fillRect(u - half, 0, half * 2, f.z + half);
      context.fillRect(u - half, f.z - half, BAYONET_TRAVEL + half * 2, half * 2);
    }
  }
  if (s.cableNotch && (spec.side === s.wireExit || spec.periodic)) {
    const angle = s.wireExit === 'bottom' ? 1.5 * Math.PI : s.wireExit === 'right' ? 0 : Math.PI;
    const u = spec.periodic ? angle * spec.radius : 0;
    const w = s.cableWidth + 2 * c;
    context.fillStyle = '#efe9de';
    context.fillRect(u - w / 2, 0, w, cableNotchHeight(s) + c);
  }
  if (s.assemblyMarks) {
    for (const mark of assemblyMarks(s)) {
      if (mark.spec.side !== spec.side) continue;
      const u = spec.periodic ? mark.along * spec.radius : mark.along;
      const poly = DIGIT_POLYGONS[mark.digit];
      context.beginPath();
      poly.forEach(([px, py], i) => {
        const x = u + (px - DIGIT_ASPECT / 2) * mark.height * (flipped ? -1 : 1);
        const y = mark.z + (py - 0.5) * mark.height;
        if (i) context.lineTo(x, y); else context.moveTo(x, y);
      });
      context.closePath();
      context.fillStyle = s.assemblyMarkSide === 'outer' ? '#f3e2c3' : '#e2bd83';
      context.fill();
    }
  }
  if (!spec.periodic && s.wallCornerJoint !== 'none') {
    const half = spec.width / 2;
    const t = s.thickness;
    if (s.wallCornerJoint === 'finger' || s.wallCornerJoint === 'dovetail') {
      const band = cornerJointBand(s);
      for (let i = 0; i < band.bands; i++) {
        const y0 = band.z0 + i * band.bandH;
        const posTab = i % 2 === 0;
        const xPos = flipped ? -half : half - t;
        const xNeg = flipped ? half - t : -half;
        context.fillStyle = posTab ? '#d8b47c' : '#efe9de';
        context.fillRect(xPos, y0, t, band.bandH);
        context.fillStyle = posTab ? '#efe9de' : '#d8b47c';
        context.fillRect(xNeg, y0, t, band.bandH);
      }
    } else if (s.wallCornerJoint === 'screw') {
      const bracketH = Math.max(10, Math.min(s.cornerJointHeight, s.panelHeight - s.baseHeight - 1 > 10 ? s.cornerJointHeight : 14));
      const zStart = Math.max(s.baseHeight + 1.0, s.panelHeight - bracketH);
      const edgeInset = t + 3.2 + 2.6;
      context.fillStyle = '#efe9de';
      for (const sign of [-1, 1]) {
        for (const hz of [zStart + bracketH * 0.28, zStart + bracketH * 0.72]) {
          context.beginPath();
          context.arc(sign * (half - edgeInset), hz, SCREW_HOLE / 2, 0, Math.PI * 2);
          context.fill();
        }
      }
    }
  }
  return canvas.toDataURL();
}

function samplePanel(panel: LampPanel, u: number, z: number): number {
  const x = Math.round((u - panel.spec.uStart) / panel.width * (panel.gridWidth - 1));
  const y = Math.round((1 - z / panel.height) * (panel.gridHeight - 1));
  return x >= 0 && x < panel.gridWidth && y >= 0 && y < panel.gridHeight ? panel.mask[y * panel.gridWidth + x] : 0;
}

export function shadowAt(panels: LampPanel[], s: LampSettings, x: number, y: number): number {
  const H = s.lightHeight;
  if (s.shape === 'round') {
    const R = s.diameter / 2;
    const k = Math.hypot(x, y) / R;
    if (k <= 1) return 0;
    const z = H * (1 - 1 / k);
    if (z >= s.panelHeight || z < 0) return 0;
    let angle = Math.atan2(y, x);
    if (angle < 0) angle += Math.PI * 2;
    return samplePanel(panels[0], angle * R, z);
  }
  const a = s.baseWidth / 2, b = s.baseLength / 2;
  const kx = Math.abs(x) / a, ky = Math.abs(y) / b;
  const k = Math.max(kx, ky);
  if (k <= 1) return 0;
  const z = H * (1 - 1 / k);
  if (z >= s.panelHeight || z < 0) return 0;
  const side: Side = kx > ky ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'top' : 'bottom');
  const panel = panels.find(candidate => candidate.side === side)!;
  const u = (side === 'top' || side === 'bottom' ? x : y) / k;
  return samplePanel(panel, u, z);
}

/** Projects the real wall contours through the LED onto the wall as smooth vector shapes. */
function renderShadow(panels: LampPanel[], s: LampSettings, wallSize: number): HTMLCanvasElement {
  // Larger physical wall images keep edges crisp when the projected shadow spans several metres.
  const size = s.largeShadow ? (s.largeShadowQuality === 'high' ? 3072 : 2048) : 1600;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d')!;
  context.setTransform(size / wallSize, 0, 0, -size / wallSize, size / 2, size / 2);
  context.beginPath();
  for (const panel of panels) {
    // Mirrored projections are reversed so nonzero filling stays consistent.
    const u = panel.spec.uStart + panel.width * 0.37, z = s.panelHeight * 0.5;
    const [x0, y0] = projectToWall(panel.spec, s, u, z);
    const [x1, y1] = projectToWall(panel.spec, s, u + 0.5, z);
    const [x2, y2] = projectToWall(panel.spec, s, u, z + 0.5);
    const reverse = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0) < 0;
    for (const shape of panel.shapes) for (const contour of shape) {
      const points = reverse ? [...contour].reverse() : contour;
      points.forEach((point, index) => {
        const [x, y] = projectToWall(panel.spec, s, point.x, point.y);
        if (index) context.lineTo(x, y); else context.moveTo(x, y);
      });
      context.closePath();
    }
  }
  context.fillStyle = '#000';
  context.fill('nonzero');
  return canvas;
}

function insideFootprint(s: LampSettings, x: number, y: number): boolean {
  if (s.shape === 'round') return Math.hypot(x, y) <= s.diameter / 2;
  return Math.abs(x) <= s.baseWidth / 2 && Math.abs(y) <= s.baseLength / 2;
}

function measureFidelity(pattern: Pattern, panels: LampPanel[], s: LampSettings, wallSize: number): number {
  const steps = s.largeShadow ? 360 : 260;
  let wanted = 0, matched = 0;
  for (let row = 0; row < steps; row++) {
    const y = (0.5 - (row + 0.5) / steps) * wallSize;
    for (let col = 0; col < steps; col++) {
      const x = ((col + 0.5) / steps - 0.5) * wallSize;
      if (insideFootprint(s, x, y)) continue;
      if (samplePattern(pattern, s, x, y) > 0.5) {
        wanted++;
        if (shadowAt(panels, s, x, y)) matched++;
      }
    }
  }
  return wanted ? matched / wanted : 1;
}

/** Adds hooks/rails first, then subtracts straight cutters; falls back to the plain panel if CSG fails. */
function finishPanel(geometry: THREE.BufferGeometry, ops: PartOps | undefined): THREE.BufferGeometry {
  if (!ops || (!ops.add.length && !ops.cut.length)) return geometry;
  try {
    let result = geometry;
    if (ops.add.length) result = union(result, concat(ops.add));
    if (ops.cut.length) result = subtract(result, concat(ops.cut));
    return mergeShells([repairMesh(result)]);
  } catch (error) {
    console.error('Panel features failed', error);
    return geometry;
  }
}

export function generateLamp(pattern: Pattern, s: LampSettings, lithoSource: LithoSource | null = null): LampDesign {
  const ops = jointOps(s);
  const panels: LampPanel[] = panelSpecs(s).map(spec => {
    const { field, grid, floating } = buildPanelField(spec, pattern, s);
    const shapes = traceShapes(field, grid);
    return {
      spec, side: spec.side, title: spec.title, width: spec.width, height: s.panelHeight,
      gridWidth: grid.gw, gridHeight: grid.gh, mask: solidMask(field), shapes,
      preview: panelPreview(shapes, spec, s),
      geometry: finishPanel(panelGeometry(shapes, spec, s, grid), ops.panels.get(spec.side)), floatingPieces: floating,
    };
  });

  const shadowHeight = s.shadowWidth * pattern.height / pattern.width;
  const angle = s.rotation * Math.PI / 180;
  const spanX = Math.abs(Math.cos(angle)) * s.shadowWidth + Math.abs(Math.sin(angle)) * shadowHeight;
  const spanY = Math.abs(Math.sin(angle)) * s.shadowWidth + Math.abs(Math.cos(angle)) * shadowHeight;
  const wallSize = 2.3 * Math.max(spanX / 2 + Math.abs(s.shiftX), spanY / 2 + Math.abs(s.shiftY), 180);

  const battery = batterySpec(s);
  const preparedLitho = s.lithophane ? prepareLithoSource(lithoSource, s) : null;
  const lithoMaps = s.lithophane ? renderLithoMaps(s, preparedLitho) : null;
  return {
    settings: s, panels, base: buildBase(s, ops), lid: buildLid(s), stand: buildStand(s),
    mountParts: buildMountParts(s),
    cornerParts: buildCornerParts(s),
    battery: battery ? buildBatteryTray(s, battery) : null, batteryInfo: battery,
    litho: s.lithophane ? buildLithophane(s, preparedLitho) : null,
    lithoSize: s.lithophane ? lithophaneSize(s) : null,
    carrier: s.lithophane && s.lithoLight === 'led' ? buildLightCarrier(s) : null,
    lithoCanvas: lithoMaps?.lit ?? null,
    lithoThicknessCanvas: lithoMaps?.depth ?? null,
    lithoArea: s.lithophane ? lidHalf(s) : null,
    colorPlates: s.lithophane && s.lithoColor ? buildColorPlates(s, preparedLitho) : [],
    lithoColorCanvas: s.lithophane && s.lithoColor ? renderColorLitho(s, preparedLitho, '#ffffff', 100) : null,
    shadowCanvas: renderShadow(panels, s, wallSize),
    wallSize, shadowHeight, fidelity: measureFidelity(pattern, panels, s, wallSize),
  };
}

export function disposeDesign(design: LampDesign) {
  design.panels.forEach(panel => panel.geometry.dispose());
  design.base.dispose(); design.lid.dispose(); design.stand.dispose();
  design.mountParts.forEach(part => part.geometry.dispose());
  design.cornerParts.forEach(part => part.geometry.dispose());
  disposeColorPlates(design.colorPlates); design.battery?.dispose(); design.litho?.dispose(); design.carrier?.dispose();
}
