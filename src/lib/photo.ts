import type { TextContours } from './fonts';
import { blurField, marchingSquares, polygonArea, simplifyClosed } from './contours';
import { applyBrushStrokes, grayscalePreview, type BrushStroke } from './brush';

export interface Component {
  pixels: number[];
  bottomX: number;
  bottomY: number;
}

export function componentsOf(mask: Uint8Array, width: number, height: number): Component[] {
  const seen = new Uint8Array(mask.length);
  const queue = new Int32Array(mask.length);
  const components: Component[] = [];

  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    seen[start] = 1;
    const pixels: number[] = [];
    let bottomX = start % width;
    let bottomY = Math.floor(start / width);

    while (head < tail) {
      const index = queue[head++];
      const x = index % width;
      const y = Math.floor(index / width);
      pixels.push(index);
      if (y > bottomY) {
        bottomY = y;
        bottomX = x;
      }
      const neighbors = [x > 0 ? index - 1 : -1, x < width - 1 ? index + 1 : -1,
        y > 0 ? index - width : -1, y < height - 1 ? index + width : -1];
      for (const next of neighbors) {
        if (next >= 0 && mask[next] && !seen[next]) {
          seen[next] = 1;
          queue[tail++] = next;
        }
      }
    }
    components.push({ pixels, bottomX, bottomY });
  }
  return components;
}

export type TraceMode = 'silhouette' | 'edges';
export type ImageRotation = 0 | 90 | 180 | 270;

export interface ImageOptions {
  /** Silhouette: everything darker than this becomes shadow. */
  threshold: number;
  invert: boolean;
  /** 0 — maximum detail, 10 — smoothest contour. */
  smoothing: number;
  mode: TraceMode;
  brightness: number;
  contrast: number;
  gamma: number;
  sharpen: number;
  removeBackground: boolean;
  backgroundTolerance: number;
  edgeSensitivity: number;
  lineWidth: number;
  flipX: boolean;
  flipY: boolean;
  imageRotation: ImageRotation;
  brushStrokes: BrushStroke[];
}

export interface ProcessedImage {
  width: number;
  height: number;
  /** Tone-corrected luminance, 0..255. */
  gray: Float32Array;
  /** 0 = background (transparent or removed). */
  alpha: Float32Array;
  preview: string;
  basePreview: string;
  /** Tone-mapped sRGB colour of the source, composited on white. */
  rgb: Uint8Array;
}

const MAX_DIMENSION = 760;
const clamp = (value: number, min: number, max: number) => (value < min ? min : value > max ? max : value);

function removeBackground(data: Uint8ClampedArray, alpha: Float32Array, width: number, height: number, tolerance: number) {
  const border: number[] = [];
  for (let x = 0; x < width; x++) border.push(x, (height - 1) * width + x);
  for (let y = 1; y < height - 1; y++) border.push(y * width, y * width + width - 1);
  const channels: number[][] = [[], [], []];
  for (const index of border) {
    if (alpha[index] < 0.5) continue;
    for (let c = 0; c < 3; c++) channels[c].push(data[index * 4 + c]);
  }
  if (!channels[0].length) return;
  // The median border colour is robust against the subject touching the frame.
  const median = channels.map(values => values.sort((a, b) => a - b)[values.length >> 1]);
  const limit = (tolerance * 2.2) ** 2;
  const close = (index: number) => {
    if (alpha[index] <= 0) return false;
    const dr = data[index * 4] - median[0], dg = data[index * 4 + 1] - median[1], db = data[index * 4 + 2] - median[2];
    return dr * dr + dg * dg + db * db <= limit;
  };
  const seen = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0, tail = 0;
  for (const index of border) {
    if (!seen[index] && close(index)) { seen[index] = 1; queue[tail++] = index; }
  }
  while (head < tail) {
    const index = queue[head++];
    alpha[index] = 0;
    const x = index % width, y = (index / width) | 0;
    const neighbors = [x > 0 ? index - 1 : -1, x < width - 1 ? index + 1 : -1, y > 0 ? index - width : -1, y < height - 1 ? index + width : -1];
    for (const next of neighbors) {
      if (next >= 0 && !seen[next] && close(next)) { seen[next] = 1; queue[tail++] = next; }
    }
  }
}

/** Orientation, background removal and tone correction: the black-and-white working image. */
export function processImage(image: HTMLImageElement, options: ImageOptions, maxDimension = MAX_DIMENSION): ProcessedImage {
  const rotated = options.imageRotation === 90 || options.imageRotation === 270;
  const sourceWidth = rotated ? image.naturalHeight : image.naturalWidth;
  const sourceHeight = rotated ? image.naturalWidth : image.naturalHeight;
  const scale = maxDimension / Math.max(sourceWidth, sourceHeight);
  const width = Math.max(8, Math.round(sourceWidth * scale));
  const height = Math.max(8, Math.round(sourceHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Браузер не поддерживает обработку изображения.');
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.translate(width / 2, height / 2);
  context.scale(options.flipX ? -1 : 1, options.flipY ? -1 : 1);
  context.rotate(options.imageRotation * Math.PI / 180);
  const drawWidth = image.naturalWidth * scale, drawHeight = image.naturalHeight * scale;
  context.drawImage(image, -drawWidth / 2, -drawHeight / 2, drawWidth, drawHeight);
  context.setTransform(1, 0, 0, 1, 0, 0);
  const data = context.getImageData(0, 0, width, height).data;

  const count = width * height;
  const alpha = new Float32Array(count);
  let gray: Float32Array = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    alpha[i] = data[i * 4 + 3] / 255;
    gray[i] = 0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2];
  }
  if (options.removeBackground) removeBackground(data, alpha, width, height, options.backgroundTolerance);

  const c = options.contrast * 2.55;
  const contrastFactor = (259 * (c + 255)) / (255 * (259 - c));
  const gammaPower = 1 / options.gamma;
  for (let i = 0; i < count; i++) {
    let g = gray[i] + options.brightness * 2.55;
    g = clamp(contrastFactor * (g - 128) + 128, 0, 255);
    gray[i] = 255 * Math.pow(g / 255, gammaPower);
  }
  if (options.sharpen > 0) {
    const blurred = blurField(gray, width, height, 1.4);
    const amount = options.sharpen / 100 * 1.6;
    const sharp = new Float32Array(count);
    for (let i = 0; i < count; i++) sharp[i] = clamp(gray[i] + amount * (gray[i] - blurred[i]), 0, 255);
    gray = sharp;
  }

  const rgb = new Uint8Array(count * 3);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) {
      let v = data[i * 4 + c] + options.brightness * 2.55;
      v = clamp(contrastFactor * (v - 128) + 128, 0, 255);
      v = 255 * Math.pow(v / 255, gammaPower);
      rgb[i * 3 + c] = Math.round(v * alpha[i] + 255 * (1 - alpha[i]));
    }
  }
  const basePreview = grayscalePreview(gray, alpha, width, height);
  gray = applyBrushStrokes(gray, width, height, options.brushStrokes ?? [], alpha);
  // Preserve chroma but match its luminance to the edited grayscale field. Local darken/erase/
  // sharpen strokes therefore affect both CMY colour plates and the neutral relief thickness.
  for (let i = 0; i < count; i++) {
    const ri = rgb[i * 3], gi = rgb[i * 3 + 1], bi = rgb[i * 3 + 2];
    const oldLuma = 0.2126 * ri + 0.7152 * gi + 0.0722 * bi;
    const target = gray[i] * alpha[i] + 255 * (1 - alpha[i]);
    if (target >= oldLuma) {
      const mix = (target - oldLuma) / Math.max(1, 255 - oldLuma);
      rgb[i * 3] = Math.round(ri + (255 - ri) * mix);
      rgb[i * 3 + 1] = Math.round(gi + (255 - gi) * mix);
      rgb[i * 3 + 2] = Math.round(bi + (255 - bi) * mix);
    } else {
      const factor = target / Math.max(1, oldLuma);
      rgb[i * 3] = Math.round(ri * factor);
      rgb[i * 3 + 1] = Math.round(gi * factor);
      rgb[i * 3 + 2] = Math.round(bi * factor);
    }
  }
  const out = context.createImageData(width, height);
  for (let i = 0; i < count; i++) {
    const v = gray[i];
    out.data[i * 4] = v; out.data[i * 4 + 1] = v; out.data[i * 4 + 2] = v;
    out.data[i * 4 + 3] = alpha[i] * 255;
  }
  context.clearRect(0, 0, width, height);
  context.putImageData(out, 0, 0);
  return { width, height, gray, alpha, rgb, preview: canvas.toDataURL('image/png'), basePreview };
}

/** Otsu's method: the threshold that best separates dark and light pixels. */
export function autoThreshold(image: HTMLImageElement, options: ImageOptions): number {
  const { gray, alpha } = processImage(image, options);
  const histogram = new Float64Array(256);
  let total = 0;
  for (let i = 0; i < gray.length; i++) {
    if (alpha[i] < 0.5) continue;
    histogram[Math.round(gray[i])]++;
    total++;
  }
  if (!total) return options.threshold;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * histogram[i];
  let sumBackground = 0, weightBackground = 0, best = 0, threshold = 128;
  for (let i = 0; i < 256; i++) {
    weightBackground += histogram[i];
    if (!weightBackground) continue;
    const weightForeground = total - weightBackground;
    if (!weightForeground) break;
    sumBackground += i * histogram[i];
    const meanBackground = sumBackground / weightBackground;
    const meanForeground = (sum - sumBackground) / weightForeground;
    const variance = weightBackground * weightForeground * (meanBackground - meanForeground) ** 2;
    if (variance > best) { best = variance; threshold = i; }
  }
  return clamp(Math.round(threshold + 0.5), 15, 245);
}

function dilate(field: Float32Array, width: number, height: number, radius: number): Float32Array {
  const temp = new Float32Array(field.length);
  const out = new Float32Array(field.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let max = -Infinity;
      for (let k = Math.max(0, x - radius); k <= Math.min(width - 1, x + radius); k++) max = Math.max(max, field[y * width + k]);
      temp[y * width + x] = max;
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let max = -Infinity;
      for (let k = Math.max(0, y - radius); k <= Math.min(height - 1, y + radius); k++) max = Math.max(max, temp[k * width + x]);
      out[y * width + x] = max;
    }
  }
  return out;
}

export interface PhotoTrace extends TextContours {
  grayPreview: string;
  basePreview: string;
  litho: { width: number; height: number; gray: Float32Array; rgb: Uint8Array };
}

/**
 * Converts an image into smooth vector contours: the processed luminance is turned into
 * a soft signed field (silhouette or edge lines), blurred and traced with marching squares.
 */
export function tracePhoto(image: HTMLImageElement, options: ImageOptions, maxDimension = MAX_DIMENSION): PhotoTrace {
  const processed = processImage(image, options, maxDimension);
  const { width, height, gray, alpha } = processed;
  let field: Float32Array = new Float32Array(width * height);

  if (options.mode === 'edges') {
    const flat = new Float32Array(gray.length);
    for (let i = 0; i < gray.length; i++) flat[i] = gray[i] * alpha[i] + 255 * (1 - alpha[i]);
    const smooth = blurField(flat, width, height, 1);
    const threshold = 0.04 + (100 - options.edgeSensitivity) / 100 * 0.5;
    field.fill(-1);
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        const gx = (smooth[i - width + 1] + 2 * smooth[i + 1] + smooth[i + width + 1]) - (smooth[i - width - 1] + 2 * smooth[i - 1] + smooth[i + width - 1]);
        const gy = (smooth[i + width - 1] + 2 * smooth[i + width] + smooth[i + width + 1]) - (smooth[i - width - 1] + 2 * smooth[i - width] + smooth[i - width + 1]);
        const magnitude = Math.hypot(gx, gy) / (4 * 255);
        field[i] = clamp((magnitude - threshold) / (threshold * 0.5 + 0.02), -1, 1);
      }
    }
    const radius = Math.round(options.lineWidth) - 1;
    if (radius > 0) field = dilate(field, width, height, radius);
    if (options.invert) for (let i = 0; i < field.length; i++) field[i] = -field[i];
  } else {
    for (let i = 0; i < field.length; i++) {
      const value = clamp((options.invert ? gray[i] - options.threshold : options.threshold - gray[i]) / 40, -1, 1);
      // Background pixels never cast a shadow, even when the image is inverted.
      field[i] = alpha[i] * value - (1 - alpha[i]);
    }
  }

  const smoothing = clamp(options.smoothing, 0, 10);
  const smooth = blurField(field, width, height, 0.6 + smoothing * 0.45);
  const minimumArea = width * height * (0.00002 + smoothing * 0.000025);
  const tolerance = 0.2 + smoothing * 0.06;
  const traced = marchingSquares(smooth, width, height, 0)
    .filter(contour => Math.abs(polygonArea(contour)) >= minimumArea)
    .map(contour => simplifyClosed(contour, tolerance))
    .filter(contour => contour.length >= 3);

  const empty = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  // Lithophane source: tone-corrected image composited onto white (transparent = bright/thin).
  const lithoGray = new Float32Array(gray.length);
  for (let i = 0; i < gray.length; i++) lithoGray[i] = gray[i] * alpha[i] + 255 * (1 - alpha[i]);
  const litho = { width, height, gray: lithoGray, rgb: processed.rgb };
  if (!traced.length) return { contours: [], bounds: empty, grayPreview: processed.preview, basePreview: processed.basePreview, litho };

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const contour of traced) {
    for (const point of contour) {
      if (point.x < minX) minX = point.x;
      if (point.x > maxX) maxX = point.x;
      if (point.y < minY) minY = point.y;
      if (point.y > maxY) maxY = point.y;
    }
  }
  const unit = 100 / Math.max(maxY - minY, 1e-6);
  return {
    contours: traced.map(contour => contour.map(point => ({ x: (point.x - minX) * unit, y: (maxY - point.y) * unit }))),
    bounds: { minX: 0, minY: 0, maxX: (maxX - minX) * unit, maxY: 100 },
    grayPreview: processed.preview,
    basePreview: processed.basePreview,
    litho,
  };
}
