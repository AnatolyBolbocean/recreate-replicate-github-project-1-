import { blurField } from './contours';

export type BrushTool = 'thicken' | 'darken' | 'sharpen' | 'erase';
export interface BrushPoint { x: number; y: number }
export interface BrushOptions { tool: BrushTool; size: number; strength: number; hardness: number }
export interface BrushStroke extends BrushOptions { points: BrushPoint[] }
export const BRUSH_DEFAULTS: BrushOptions = { tool: 'thicken', size: 8, strength: 70, hardness: 75 };
export const BRUSH_TOOLS: { id: BrushTool; label: string; hint: string }[] = [
  { id: 'thicken', label: 'Утолщить', hint: 'Расширяет существующие тёмные линии в области кисти.' },
  { id: 'darken', label: 'Затемнить', hint: 'Добавляет тёмный материал и усиливает слабые участки.' },
  { id: 'sharpen', label: 'Резкость', hint: 'Локально усиливает контуры, не меняя общую яркость.' },
  { id: 'erase', label: 'Ластик', hint: 'Убирает тёмные участки и открывает светлый фон.' },
];

const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v));

/** Keep imported presets bounded and discard malformed brush data. */
export function sanitizeStrokes(value: unknown): BrushStroke[] {
  if (!Array.isArray(value)) return [];
  const result: BrushStroke[] = [];
  for (const raw of value.slice(0, 64)) {
    if (!raw || typeof raw !== 'object' || !BRUSH_TOOLS.some(t => t.id === raw.tool) || !Array.isArray(raw.points)) continue;
    const points = raw.points.slice(0, 1200).filter((p: BrushPoint) => p && Number.isFinite(p.x) && Number.isFinite(p.y))
      .map((p: BrushPoint) => ({ x: clamp(p.x), y: clamp(p.y) }));
    if (!points.length) continue;
    const number = (v: unknown, fallback: number, min: number, max: number) => typeof v === 'number' && Number.isFinite(v) ? clamp(v, min, max) : fallback;
    result.push({ tool: raw.tool, size: number(raw.size, 8, 1, 30), strength: number(raw.strength, 70, 1, 100), hardness: number(raw.hardness, 75, 0, 100), points });
  }
  return result;
}

/** Brush coordinates follow the image when its orientation is changed. */
export function transformStrokes(strokes: BrushStroke[], action: 'flipX' | 'flipY' | 'rotate', turns = 1): BrushStroke[] {
  return strokes.map(stroke => ({ ...stroke, points: stroke.points.map(point => {
    let { x, y } = point;
    if (action === 'flipX') x = 1 - x;
    if (action === 'flipY') y = 1 - y;
    if (action === 'rotate') for (let i = 0; i < ((turns % 4) + 4) % 4; i++) [x, y] = [1 - y, x];
    return { x, y };
  }) }));
}

/** Sparse, feathered stroke mask. Repeated stamps never accumulate within one stroke. */
function strokeMask(stroke: BrushStroke, width: number, height: number) {
  const radius = Math.max(1, Math.min(width, height) * stroke.size / 200);
  const r = Math.ceil(radius);
  const mask = new Float32Array(width * height);
  const stamp = (x: number, y: number) => {
    const left = Math.max(0, Math.floor(x - r)), right = Math.min(width - 1, Math.ceil(x + r));
    const top = Math.max(0, Math.floor(y - r)), bottom = Math.min(height - 1, Math.ceil(y + r));
    for (let yy = top; yy <= bottom; yy++) for (let xx = left; xx <= right; xx++) {
      const d = Math.hypot(xx - x, yy - y) / radius;
      if (d >= 1) continue;
      const inner = stroke.hardness / 100 * 0.95;
      const a = d <= inner ? 1 : 1 - (d - inner) / (1 - inner || 1);
      const index = yy * width + xx;
      mask[index] = Math.max(mask[index], a * a * (3 - 2 * a));
    }
  };
  let previous: BrushPoint | null = null;
  for (const p of stroke.points) {
    const x = p.x * (width - 1), y = p.y * (height - 1);
    if (previous) {
      const distance = Math.hypot(x - previous.x, y - previous.y);
      const steps = Math.min(200, Math.max(1, Math.ceil(distance / Math.max(1, radius * 0.35))));
      for (let i = 1; i <= steps; i++) stamp(previous.x + (x - previous.x) * i / steps, previous.y + (y - previous.y) * i / steps);
    } else stamp(x, y);
    previous = { x, y };
  }
  return mask;
}

/**
 * Nondestructive local edits on grayscale pixels. Thicken is a morphological dark
 * dilation, darken paints ink, sharpen is a local unsharp mask, erase restores white.
 * The same operation drives canvas preview, silhouette tracing and lithophane relief.
 */
export function applyBrushStrokes(gray: Float32Array, width: number, height: number, strokes: BrushStroke[], alpha?: Float32Array): Float32Array {
  let out = gray.slice();
  for (const stroke of strokes) {
    if (!stroke.points.length) continue;
    const mask = strokeMask(stroke, width, height);
    const source = out.slice();
    const alphaBefore = alpha?.slice();
    const strength = stroke.strength / 100;
    const blurred = stroke.tool === 'sharpen' ? blurField(source, width, height, 1.6) : null;
    const dilation = stroke.tool === 'thicken' ? Math.max(1, Math.round(strength * 4)) : 0;
    for (let i = 0; i < mask.length; i++) {
      const amount = mask[i] * strength;
      if (amount < 0.002) continue;
      const a = alphaBefore?.[i] ?? 1;
      const base = source[i] * a + 255 * (1 - a);
      if (stroke.tool === 'darken') {
        const target = base * 0.08;
        out[i] = base + (target - base) * amount;
        if (alpha) alpha[i] = 1;
      } else if (stroke.tool === 'erase') {
        out[i] = base + (255 - base) * amount;
        if (alpha) alpha[i] = 1;
      } else if (stroke.tool === 'sharpen' && blurred) {
        out[i] = clamp(base + (base - blurred[i]) * 2.8 * amount, 0, 255);
      } else if (stroke.tool === 'thicken') {
        const x = i % width, y = Math.floor(i / width);
        let min = base;
        for (let dy = -dilation; dy <= dilation; dy++) for (let dx = -dilation; dx <= dilation; dx++) {
          if (dx * dx + dy * dy > dilation * dilation) continue;
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || xx >= width || yy < 0 || yy >= height) continue;
          const n = yy * width + xx;
          const na = alphaBefore?.[n] ?? 1;
          min = Math.min(min, source[n] * na + 255 * (1 - na));
        }
        out[i] = base + (min - base) * amount;
        if (alpha && min < base) alpha[i] = 1;
      }
    }
  }
  return out;
}

export function grayscalePreview(gray: Float32Array, alpha: Float32Array, width: number, height: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return '';
  const pixels = context.createImageData(width, height);
  for (let i = 0; i < gray.length; i++) {
    const v = Math.round(clamp(gray[i], 0, 255));
    pixels.data[i * 4] = pixels.data[i * 4 + 1] = pixels.data[i * 4 + 2] = v;
    pixels.data[i * 4 + 3] = Math.round(alpha[i] * 255);
  }
  context.putImageData(pixels, 0, 0);
  return canvas.toDataURL('image/png');
}
