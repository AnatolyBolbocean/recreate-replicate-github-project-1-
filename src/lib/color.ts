/**
 * Colour science helpers shared by the preview, the 3D scene and the lithophane simulation.
 * All lighting is computed in linear space, then tone-mapped and encoded to sRGB once.
 */

export type RGB = [number, number, number];

export const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

export function srgbToLinear(channel: number): number {
  const v = clamp01(channel);
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(channel: number): number {
  const v = Math.max(0, channel);
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

export function hexToSrgb(hex: string): RGB {
  const clean = /^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : 'ffffff';
  return [parseInt(clean.slice(0, 2), 16) / 255, parseInt(clean.slice(2, 4), 16) / 255, parseInt(clean.slice(4, 6), 16) / 255];
}

export function hexToLinear(hex: string): RGB {
  return hexToSrgb(hex).map(srgbToLinear) as RGB;
}

/** Planckian black-body colour, normalised so the brightest channel equals 1. */
export function kelvinToLinear(kelvin: number): RGB {
  const t = Math.max(1000, Math.min(40000, kelvin)) / 100;
  let r: number, g: number, b: number;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = 255;
  }
  const rgb: RGB = [clamp01(r / 255), clamp01(g / 255), clamp01(b / 255)];
  const linear = rgb.map(srgbToLinear) as RGB;
  const peak = Math.max(...linear, 1e-4);
  return [linear[0] / peak, linear[1] / peak, linear[2] / peak];
}

/** Hue and saturation of an sRGB colour, keeping luminance; used for chroma of the light. */
export function desaturate(linear: RGB, amount: number): RGB {
  const luminance = 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  return linear.map(channel => luminance + (channel - luminance) * amount) as RGB;
}

/** ACES filmic curve (Narkowicz fit), exposure applied before the curve. */
export function toneMap(linear: RGB, exposure = 1): RGB {
  const curve = (x: number) => {
    const v = Math.max(0, x) * exposure;
    return clamp01((v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14));
  };
  return [curve(linear[0]), curve(linear[1]), curve(linear[2])];
}

export function linearToCss(linear: RGB, exposure = 1): string {
  const mapped = toneMap(linear, exposure).map(linearToSrgb);
  return `rgb(${mapped.map(v => Math.round(clamp01(v) * 255)).join(' ')})`;
}

export function hexToCss(hex: string, multiplier = 1): string {
  const linear = hexToLinear(hex);
  return linearToCss(linear.map(v => v * multiplier) as RGB);
}

/**
 * Beer–Lambert transmission through a slab stack.
 * CMY inks are modelled as real subtractive filters: cyan absorbs red, magenta green,
 * yellow blue, while the neutral (K) density attenuates all wavelengths similarly.
 */
export const INK_ABSORPTION = {
  // Cyan transmits G+B, magenta R+B, yellow R+G; off-diagonals stay low for clean RGB masks.
  c: [3.6, 0.16, 0.18] as RGB,
  m: [0.2, 3.5, 0.22] as RGB,
  y: [0.18, 0.2, 3.3] as RGB,
  k: [0.62, 0.61, 0.6] as RGB,
};

export function subtractiveTransmission(thickness: { c: number; m: number; y: number; k: number }): RGB {
  const channel = (index: number) => Math.exp(
    -(INK_ABSORPTION.c[index] * thickness.c
      + INK_ABSORPTION.m[index] * thickness.m
      + INK_ABSORPTION.y[index] * thickness.y
      + INK_ABSORPTION.k[index] * thickness.k),
  );
  return [channel(0), channel(1), channel(2)];
}

/** CMYK ink coverage (0..1) from an sRGB pixel; saturation boosts the chromatic inks. */
export function cmykFromSrgb(r: number, g: number, b: number, saturation = 1): { c: number; m: number; y: number; k: number } {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const k = 1 - max;
  const denominator = 1 - k;
  if (denominator < 1e-4) return { c: 0, m: 0, y: 0, k: 1 };
  let c = (1 - r - k) / denominator;
  let m = (1 - g - k) / denominator;
  let y = (1 - b - k) / denominator;
  // Chroma boost: push inks away from neutral while keeping the same black density.
  const boost = (ink: number) => clamp01(0.5 + (ink - 0.5) * saturation);
  c = boost(c); m = boost(m); y = boost(y);
  return { c, m, y, k };
}

/** Approximate display colour of a printed CMY(K) stack for swatches and legends. */
export function previewSubtractive(ink: { c: number; m: number; y: number; k: number }, thickness = 0.9): RGB {
  const linear = subtractiveTransmission({ c: ink.c * thickness, m: ink.m * thickness, y: ink.y * thickness, k: ink.k * 3.2 });
  return toneMap(linear, 1.15);
}

export function rgbToCss(rgb: RGB): string {
  return `rgb(${rgb.map(v => Math.round(clamp01(v) * 255)).join(' ')})`;
}
