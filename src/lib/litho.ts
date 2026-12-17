import { blurField } from './contours';
import { FLOOR_T, STAND_R, WALL_T, boxSize, innerBossProtrusion, lidHasRim, lidRimHeight, type LampSettings } from './lampTypes';
import { hexToLinear, linearToSrgb, srgbToLinear, toneMap, type RGB } from './color';

export interface LithoSource {
  width: number;
  height: number;
  /** Luminance 0..255 (transparent areas already composited on white). */
  gray: Float32Array;
  /** Optional tone-mapped sRGB colour for the colour lithophane layers. */
  rgb?: Uint8Array;
}

const clamp = (value: number, min: number, max: number) => (value < min ? min : value > max ? max : value);
const ABSORPTION = 1.2;
const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Applies independent Gaussian smoothing for the lithophane relief. */
export function prepareLithoSource(source: LithoSource | null, s: LampSettings): LithoSource | null {
  if (!source) return null;
  let gray: Float32Array = source.gray.slice();
  if (s.lithoAutoLevels) {
    const histogram = new Uint32Array(256);
    for (const value of gray) histogram[Math.round(clamp(value, 0, 255))]++;
    const percentile = (fraction: number) => {
      const target = gray.length * fraction; let sum = 0;
      for (let i = 0; i < 256; i++) { sum += histogram[i]; if (sum >= target) return i; }
      return 255;
    };
    const low = percentile(0.005), high = percentile(0.995);
    if (high - low >= 24) for (let i = 0; i < gray.length; i++) gray[i] = clamp((gray[i] - low) * 255 / (high - low), 0, 255);
  }
  if (s.lithoDetail > 0) {
    const soft = blurField(gray, source.width, source.height, 2.5);
    const amount = s.lithoDetail / 100 * 1.8;
    for (let i = 0; i < gray.length; i++) gray[i] = clamp(gray[i] + (gray[i] - soft[i]) * amount, 0, 255);
  }
  const sigma = clamp(s.lithoBlur, 0, 5) * 0.65;
  if (sigma > 0.05) gray = blurField(gray, source.width, source.height, sigma);
  let rgb = source.rgb;
  if (rgb && sigma > 0.05) {
    const blurred = new Uint8Array(rgb.length);
    for (let c = 0; c < 3; c++) {
      const plane = new Float32Array(source.width * source.height);
      for (let i = 0; i < plane.length; i++) plane[i] = rgb[i * 3 + c];
      const soft = blurField(plane, source.width, source.height, sigma);
      for (let i = 0; i < plane.length; i++) blurred[i * 3 + c] = Math.max(0, Math.min(255, Math.round(soft[i])));
    }
    rgb = blurred;
  }
  return { width: source.width, height: source.height, gray, rgb };
}

/** Half-sizes of the lithophane lid plate (matches the box outer outline with a slight 0.25 mm chamfer margin). */
export function lidHalf(s: LampSettings) {
  const box = boxSize(s);
  const round = s.shape === 'round';
  return { x: (round ? box.r : box.ax) - 0.25, y: (round ? box.r : box.ay) - 0.25, round };
}

/** Radius of the hole for the LED stand in the lid. */
export function lidHoleRadius(s: LampSettings): number {
  return s.standFit === 'press' ? STAND_R + Math.max(0.05, s.clearance * 0.5) : STAND_R + 0.4;
}

/** Real total plate thickness range, mm (brightest areas = minT, darkest = maxT). */
export function lithoRange(s: LampSettings) {
  const minT = clamp(s.lithoMin, 0.4, 1.4);
  const maxT = Math.max(minT + 0.6, clamp(s.lithoDepth, 1.2, 4.0));
  return { minT, maxT };
}

/** Thickness for a luminance l in 0..1: dark → thick (blocks light), light → thin (glows). */
export function lithoThickness(s: LampSettings, l: number): number {
  const { minT, maxT } = lithoRange(s);
  const base = s.lithoInvert ? 1 - l : l;
  const tone = clamp(0.5 + (base - 0.5) * s.lithoContrast, 0, 1) ** s.lithoGamma;
  // An inverse transmission curve keeps midtones visible instead of mapping grey to muddy shadows.
  const darkest = Math.exp(-ABSORPTION * (maxT - minT));
  return minT - Math.log(darkest + (1 - darkest) * tone) / ABSORPTION;
}

/** Exact lid plate thickness at point (x, y) in mm, including the perimeter border and stand-hole collar. */
export function lithoThicknessAt(
  s: LampSettings,
  map: (x: number, y: number) => number,
  x: number,
  y: number,
  half: { x: number; y: number; round: boolean },
  holeR: number,
): number {
  const { maxT } = lithoRange(s);
  let t = lithoThickness(s, map(x, y));

  // The bearing edge and flange collar sit at Z=0 even though the relief faces inwards.
  const edgeDist = half.round ? half.x - Math.hypot(x, y) : Math.min(half.x - Math.abs(x), half.y - Math.abs(y));
  const border = Math.max(0.85, s.lithoBorder);
  const edgeBlend = 1 - smoothstep(border - 0.25, border + 0.8, edgeDist);
  t += (maxT - t) * edgeBlend;

  // Reinforced collar around the central stand hole so the press-fit stand never tears thin plastic.
  const r = Math.hypot(x, y);
  if (r < holeR + 3.3) {
    const blend = 1 - smoothstep(holeR + 1.3, holeR + 3.3, r);
    t += (maxT - t) * blend;
  }
  return t;
}

function bilinear(source: LithoSource, u: number, v: number): number {
  const { width, height, gray } = source;
  const fx = clamp(u * (width - 1), 0, width - 1.001);
  const fy = clamp((1 - v) * (height - 1), 0, height - 1.001);
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const tx = fx - x0, ty = fy - y0;
  const at = (x: number, y: number) => gray[y * width + x] / 255;
  return (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) + (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
}

/** Size of the image on the lid in mm (accounting for the inner area inside the border frame). */
export function lithoImageSize(s: LampSettings, source: LithoSource, halfX: number, halfY: number): [number, number] {
  const aspect = source.width / source.height;
  const inset = Math.max(0, s.lithoBorder);
  const areaX = Math.max(10, (halfX - inset) * 2);
  const areaY = Math.max(10, (halfY - inset) * 2);
  let w: number, h: number;
  if (s.lithoFit === 'stretch') { w = areaX; h = areaY; }
  else if (s.shape === 'round' && s.lithoFit === 'contain') {
    h = areaX / Math.hypot(aspect, 1);
    w = h * aspect;
  }
  else {
    const wide = aspect > areaX / areaY;
    const fitWidth = s.lithoFit === 'contain' ? wide : !wide;
    if (fitWidth) { w = areaX; h = areaX / aspect; } else { h = areaY; w = areaY * aspect; }
  }
  const k = s.lithoScale / 100;
  return [w * k, h * k];
}

/** Luminance (0..1) of the picture at lid point (x, y), mm. Outside the picture is bright/thin. */
export function lithoMap(s: LampSettings, source: LithoSource | null, halfX: number, halfY: number): (x: number, y: number) => number {
  if (!source) return () => 0.5;
  const [w, h] = lithoImageSize(s, source, halfX, halfY);
  const angle = (s.lithoRotation * Math.PI) / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return (x, y) => {
    const dx = x - s.lithoShiftX, dy = y - s.lithoShiftY;
    const u = (dx * cos + dy * sin) / w + 0.5;
    const v = (-dx * sin + dy * cos) / h + 0.5;
    if (u < 0 || u > 1 || v < 0 || v > 1) return s.lithoInvert ? 0 : 1;
    return bilinear(source, u, v);
  };
}

/** Normalised source-image coordinates for every lid point, including fit/rotation. */
export function lithoUv(s: LampSettings, source: LithoSource | null, halfX: number, halfY: number): (x: number, y: number) => [number, number] | null {
  if (!source) return () => null;
  const [w, h] = lithoImageSize(s, source, halfX, halfY);
  const angle = (s.lithoRotation * Math.PI) / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return (x, y) => {
    const dx = x - s.lithoShiftX, dy = y - s.lithoShiftY;
    const u = (dx * cos + dy * sin) / w + 0.5;
    const v = (-dx * sin + dy * cos) / h + 0.5;
    return u < 0 || u > 1 || v < 0 || v > 1 ? null : [u, v];
  };
}

/* ------------------------------------------- perimeter LED strip layout */

export interface StripLayout {
  round: boolean;
  /** Inner wall half-sizes (rect) or radius (round), mm. */
  ix: number;
  iy: number;
  ir: number;
  /** Total inner contour length to cut, mm. */
  length: number;
  width: number;
  bottom: number;
  top: number;
  centerZ: number;
  availableH: number;
  fits: boolean;
  minBaseHeight: number;
  hasLedge: boolean;
  ledgeZ0: number;
  ledgeZ1: number;
  ledgeDepth: number;
  pitch: number;
  ledCount: number;
  bossProtrusion: number;
}

/** Computes exact placement of the self-adhesive LED strip glued around the inner contour of the box. */
export function stripLayout(s: LampSettings): StripLayout {
  const box = boxSize(s);
  const round = s.shape === 'round';
  const ix = box.ax - WALL_T;
  const iy = box.ay - WALL_T;
  const ir = box.r - WALL_T;
  const length = round ? 2 * Math.PI * ir : 4 * (ix + iy);
  const width = clamp(s.lithoStripWidth, 4, 12);
  const rimClearance = lidHasRim(s) ? lidRimHeight(s) + 0.4 : 0.6;
  const topLimit = s.baseHeight - rimClearance;
  const bottomLimit = FLOOR_T;
  const availableH = Math.max(0, topLimit - bottomLimit);
  const fits = availableH >= width - 0.05;
  const minBaseHeight = Math.ceil(FLOOR_T + width + rimClearance + 0.5);
  const desiredTop = s.baseHeight - s.lithoGap;
  const top = fits ? clamp(desiredTop, bottomLimit + width, topLimit) : topLimit;
  const bottom = fits ? top - width : Math.max(bottomLimit, top - width);
  const centerZ = (bottom + top) / 2;
  const ledgeH = 1.2;
  const ledgeDepth = 1.2;
  const hasLedge = s.lithoStripLedge && bottom >= FLOOR_T + ledgeH + 0.2;
  const pitch = s.lithoStripDensity === '60' ? 1000 / 60 : s.lithoStripDensity === '120' ? 1000 / 120 : 4.0;
  const ledCount = s.lithoStripDensity === 'cob' ? 0 : Math.max(8, Math.round(length / pitch));
  return {
    round, ix, iy, ir, length, width, bottom, top, centerZ, availableH, fits, minBaseHeight,
    hasLedge, ledgeZ0: bottom - ledgeH, ledgeZ1: bottom, ledgeDepth, pitch, ledCount,
    bossProtrusion: innerBossProtrusion(s),
  };
}

export interface PerimeterEmitter {
  x: number;
  y: number;
  /** Inward unit normal in XY plane. */
  nx: number;
  ny: number;
  z: number;
}

/** LED emitter points distributed around the inner perimeter wall of the box, facing inward. */
export function perimeterEmitters(s: LampSettings): PerimeterEmitter[] {
  const layout = stripLayout(s);
  const inset = 1.0;
  const z = layout.centerZ;
  const emitters: PerimeterEmitter[] = [];
  if (layout.round) {
    const r = Math.max(8, layout.ir - inset);
    const count = layout.ledCount || Math.max(36, Math.round((2 * Math.PI * r) / 4.5));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      emitters.push({ x: ca * r, y: sa * r, nx: -ca, ny: -sa, z });
    }
    return emitters;
  }
  const hx = Math.max(8, layout.ix - inset);
  const hy = Math.max(8, layout.iy - inset);
  const sides: { x0: number; y0: number; x1: number; y1: number; nx: number; ny: number }[] = [
    { x0: -hx, y0: hy, x1: hx, y1: hy, nx: 0, ny: -1 },
    { x0: hx, y0: hy, x1: hx, y1: -hy, nx: -1, ny: 0 },
    { x0: hx, y0: -hy, x1: -hx, y1: -hy, nx: 0, ny: 1 },
    { x0: -hx, y0: -hy, x1: -hx, y1: hy, nx: 1, ny: 0 },
  ];
  for (const side of sides) {
    const len = Math.hypot(side.x1 - side.x0, side.y1 - side.y0);
    const n = Math.max(2, Math.round(len / layout.pitch));
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n;
      emitters.push({
        x: side.x0 + (side.x1 - side.x0) * f,
        y: side.y0 + (side.y1 - side.y0) * f,
        nx: side.nx,
        ny: side.ny,
        z,
      });
    }
  }
  return emitters;
}

/* ------------------------------------------- individual point LEDs */

export interface PointLed { x: number; y: number }

/** Positions of individual 5 mm LEDs under the lid — always clear of the central stand flange. */
export function pointLedSources(s: LampSettings): PointLed[] {
  const box = boxSize(s);
  const round = s.shape === 'round';
  const ix = (round ? box.r : box.ax) - WALL_T - 5;
  const iy = (round ? box.r : box.ay) - WALL_T - 5;
  const count = clamp(Math.round(s.lithoLightCount), 2, 8);
  const k = round ? 0.62 : 0.58;
  if (!round && count === 2) return iy >= ix ? [{ x: 0, y: -0.52 * iy }, { x: 0, y: 0.52 * iy }] : [{ x: -0.52 * ix, y: 0 }, { x: 0.52 * ix, y: 0 }];
  if (!round && count === 4) return [
    { x: -0.52 * ix, y: -0.52 * iy }, { x: 0.52 * ix, y: -0.52 * iy },
    { x: -0.52 * ix, y: 0.52 * iy }, { x: 0.52 * ix, y: 0.52 * iy },
  ];
  if (!round && count === 6) return [
    { x: -0.52 * ix, y: -0.62 * iy }, { x: 0.52 * ix, y: -0.62 * iy },
    { x: -0.55 * ix, y: 0 }, { x: 0.55 * ix, y: 0 },
    { x: -0.52 * ix, y: 0.62 * iy }, { x: 0.52 * ix, y: 0.62 * iy },
  ];
  if (!round && count === 8) return [
    { x: -0.58 * ix, y: -0.64 * iy }, { x: 0, y: -0.64 * iy }, { x: 0.58 * ix, y: -0.64 * iy },
    { x: -0.58 * ix, y: 0 }, { x: 0.58 * ix, y: 0 },
    { x: -0.58 * ix, y: 0.64 * iy }, { x: 0, y: 0.64 * iy }, { x: 0.58 * ix, y: 0.64 * iy },
  ];
  return Array.from({ length: count }, (_, i) => {
    const a = Math.PI / 2 + (i * Math.PI * 2) / count;
    return { x: Math.cos(a) * ix * k, y: Math.sin(a) * iy * k };
  });
}

/** Height of the individual LED tips above the wall, mm. */
export function lightTipHeight(s: LampSettings): number {
  return Math.max(FLOOR_T + 5.6, s.baseHeight - s.lithoGap);
}

/* ------------------------------------------- backlit simulation */

/**
 * Computes a smooth, physically motivated irradiance grid (direct light + internal box bounce)
 * so the lithophane preview shows authentic perimeter glow for strips and soft pools for point LEDs.
 */
export function lithoIllumination(s: LampSettings, half: { x: number; y: number; round: boolean }, gw: number, gh: number): Float32Array {
  const grid = new Float32Array(gw * gh);
  const isStrip = s.lithoLight === 'strip';
  const layout = isStrip ? stripLayout(s) : null;
  const stripPts = isStrip ? perimeterEmitters(s) : [];
  const leds = isStrip ? [] : pointLedSources(s);
  const h = isStrip ? Math.max(3, s.baseHeight - layout!.centerZ) : Math.max(3, s.baseHeight - lightTipHeight(s));
  const diffusion = s.lithoDiffusion / 100;
  const scatter = (isStrip ? 4 + layout!.width * 0.35 : 4 + h * 0.24) + diffusion * 8;
  const s2 = scatter * scatter;

  let sum = 0, count = 0;
  for (let gy = 0; gy < gh; gy++) {
    const y = (0.5 - gy / (gh - 1)) * 2 * half.y;
    for (let gx = 0; gx < gw; gx++) {
      const x = (gx / (gw - 1) - 0.5) * 2 * half.x;
      let e = 0;
      if (isStrip) {
        for (let k = 0; k < stripPts.length; k++) {
          const pt = stripPts[k];
          const dx = x - pt.x, dy = y - pt.y;
          const r2 = dx * dx + dy * dy + h * h;
          const r = Math.sqrt(r2);
          const cosEmit = Math.max(0, (dx * pt.nx + dy * pt.ny) / r);
          const cosInc = h / r;
          // Wide-angle SMD strip mounted on inner wall facing inward + soft diffusion through PLA.
          e += ((0.28 + 0.72 * cosEmit) * (0.28 + 0.72 * cosInc)) / (r2 + s2);
        }
      } else {
        for (let k = 0; k < leds.length; k++) {
          const pt = leds[k];
          const dx = x - pt.x, dy = y - pt.y;
          const r2 = dx * dx + dy * dy + h * h;
          const r = Math.sqrt(r2);
          e += (h / r) / (r2 + s2);
        }
      }
      grid[gy * gw + gx] = e;
      if (!half.round || Math.hypot(x, y) <= half.x) { sum += e; count++; }
    }
  }
  const mean = count && sum > 0 ? sum / count : 1;
  const smoothed = diffusion > 0 ? blurField(grid, gw, gh, diffusion * 3.4) : grid;
  const bounce = (isStrip ? 0.38 : 0.18) + diffusion * 0.36;
  for (let i = 0; i < smoothed.length; i++) {
    smoothed[i] = (1 - bounce) * Math.min(2.3, smoothed[i] / mean) + bounce;
  }
  return smoothed;
}

export function sampleGrid(grid: Float32Array, gw: number, gh: number, u: number, v: number): number {
  const fx = clamp(u * (gw - 1), 0, gw - 1.001);
  const fy = clamp(v * (gh - 1), 0, gh - 1.001);
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const tx = fx - x0, ty = fy - y0;
  const row0 = y0 * gw, row1 = (y0 + 1) * gw;
  return (grid[row0 + x0] * (1 - tx) + grid[row0 + x0 + 1] * tx) * (1 - ty)
    + (grid[row1 + x0] * (1 - tx) + grid[row1 + x0 + 1] * tx) * ty;
}

/**
 * Backlit appearance of the lid as a high-resolution grayscale canvas (transparent outside the lid).
 * Brightness = smooth cavity irradiance × Beer-Lambert transmission through the real STL thickness.
 */
export function renderLithoMaps(s: LampSettings, source: LithoSource | null) {
  if (!source) return null;
  const half = lidHalf(s);
  const longest = 768;
  const ratio = half.x / half.y;
  const width = ratio >= 1 ? longest : Math.max(64, Math.round(longest * ratio));
  const height = ratio >= 1 ? Math.max(64, Math.round(longest / ratio)) : longest;
  const map = lithoMap(s, source, half.x, half.y);
  const { minT, maxT } = lithoRange(s);
  const holeR = lidHoleRadius(s);

  const gw = Math.max(48, Math.round(width / 4));
  const gh = Math.max(48, Math.round(height / 4));
  const illumGrid = lithoIllumination(s, half, gw, gh);

  const surface = () => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d')!;
    return { canvas, context, pixels: context.createImageData(width, height) };
  };
  const lit = surface(), depth = surface();
  const filmGain = Math.exp(-0.65 * (minT - 0.65));
  for (let py = 0; py < height; py++) {
    const v = (py + 0.5) / height;
    const y = (0.5 - v) * 2 * half.y;
    for (let px = 0; px < width; px++) {
      const u = (px + 0.5) / width;
      const x = (u - 0.5) * 2 * half.x;
      const r = Math.hypot(x, y);
      if ((half.round && r > half.x) || r < holeR) continue;
      const thickness = lithoThicknessAt(s, map, x, y, half, holeR);
      const transmission = Math.exp(-ABSORPTION * (thickness - minT));
      const illum = sampleGrid(illumGrid, gw, gh, u, v);
      const value = Math.round(clamp((0.008 + transmission * filmGain * illum) / 1.08, 0, 1) * 255);
      const i = (py * width + px) * 4;
      lit.pixels.data[i] = lit.pixels.data[i + 1] = lit.pixels.data[i + 2] = value;
      lit.pixels.data[i + 3] = 255;
      const fraction = clamp((thickness - minT) / (maxT - minT), 0, 1);
      depth.pixels.data.set([51 + 176 * fraction, 69 + 111 * fraction, 74 + 51 * fraction, 255], i);
    }
  }
  lit.context.putImageData(lit.pixels, 0, 0);
  depth.context.putImageData(depth.pixels, 0, 0);
  return { lit: lit.canvas, depth: depth.canvas };
}

/**
 * Physically based colouring of the backlit canvas: sRGB → linear, multiply by the LED
 * spectrum (slightly desaturated by the diffuser), ACES tone-map, then encode to sRGB.
 */
export function tintLight(canvas: HTMLCanvasElement, color: string, brightness = 100, whiteBalance = 0): string {
  const out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height;
  const context = out.getContext('2d')!;
  context.drawImage(canvas, 0, 0);
  const image = context.getImageData(0, 0, out.width, out.height);
  const tint = hexToLinear(color);
  // Colour lithophane is white-balanced so the printed inks, not the warm LED, set the hue.
  const light: RGB = [0, 1, 2].map(i => tint[i] * (1 - whiteBalance) + 1 * whiteBalance) as RGB;
  const gain = clamp(brightness / 100, 0.1, 2) * 1.25;
  const d = image.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const r = srgbToLinear(d[i] / 255), g = srgbToLinear(d[i + 1] / 255), b = srgbToLinear(d[i + 2] / 255);
    const mapped = toneMap([r * light[0] * gain, g * light[1] * gain, b * light[2] * gain], 1.1) as RGB;
    d[i] = Math.round(clamp(linearToSrgb(mapped[0]), 0, 1) * 255);
    d[i + 1] = Math.round(clamp(linearToSrgb(mapped[1]), 0, 1) * 255);
    d[i + 2] = Math.round(clamp(linearToSrgb(mapped[2]), 0, 1) * 255);
  }
  context.putImageData(image, 0, 0);
  return out.toDataURL();
}
