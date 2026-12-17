import { FLOOR_T, magnetSpec, maxFastenerCount, minBoxHeightForMagnet, minBoxHeightForSnap, minCylinderDiameter, minimumLightHeight, type LampSettings } from './lib/lampTypes';
import type { ImageOptions } from './lib/photo';
import { sanitizeStrokes } from './lib/brush';

export type Mode = 'photo' | 'text';
export type View = 'shadow' | 'model' | 'panels' | 'mask' | 'litho';
export type SectionId = 'source' | 'image' | 'shadow' | 'shape' | 'joints' | 'lid' | 'light' | 'print' | 'presets';
export type LightEffect = 'steady' | 'candle' | 'pulse' | 'rainbow';
export type LedType = 'smd0603' | 'smd2835' | 'led5' | 'cob' | 'custom';

export interface TextOptions {
  text: string;
  fontId: string;
  spacing: number;
}

export interface Settings extends LampSettings, ImageOptions, TextOptions {}

export interface LightSettings {
  color: string;
  brightness: number;
  ambient: number;
  ledType: LedType;
  ledSize: number;
  effect: LightEffect;
  wallColor: string;
}

export interface PhotoSource {
  image: HTMLImageElement;
  url: string;
  name: string;
  example: boolean;
}

export const DEFAULT_IMAGE: ImageOptions = {
  threshold: 140, invert: false, smoothing: 3, mode: 'silhouette',
  brightness: 0, contrast: 0, gamma: 1, sharpen: 0,
  removeBackground: false, backgroundTolerance: 30,
  edgeSensitivity: 60, lineWidth: 3,
  flipX: false, flipY: false, imageRotation: 0, brushStrokes: [],
};

export const DEFAULT_SETTINGS: Settings = {
  shape: 'rect', shadowWidth: 600, shiftX: 0, shiftY: 0, rotation: 0,
  baseWidth: 118, baseLength: 148, diameter: 130, baseHeight: 20, lightHeight: 90, panelHeight: 75, thickness: 2,
  connect: true, bridgeWidth: 1.8, webBoost: 0.25, panelBaseBand: 1, cornerGap: 0.05,
  wallJoint: 'snap', snapCount: 2, snapDepth: 0.6, snapPlay: 0.45, magnetDiameter: 6, magnetThickness: 2, clearance: 0.2,
  lidFit: 'snap', lidLockCount: 4, lidSnapDepth: 0.7, standFit: 'press', standAnchor: 'floorSocket',
  wallCornerJoint: 'none', cornerJointHeight: 24, cornerTabCount: 3, keyholes: true, cableNotch: true, cableWidth: 5,
  assemblyMarks: true, assemblyMarkDepth: 0.6, assemblyMarkSide: 'inner',
  ledCube: false, ledCubeSize: 14, ledCubeMount: 'separate', lightMount: 'cylinder', wireHole: 2.4, wireRoute: 'axial', wireExit: 'bottom', ledSocketDiameter: 5.2, cylinderDiameter: 28, cylinderHeight: 36, capHeight: 7, diffuserWall: 1.2, swivelAngle: 0, clipWidth: 10,
  xSquareSize: 14, xArmLength: 14, xArmWidth: 4, xHeight: 12,
  mountJoint: 'thread', mountThreadPitch: 1.2, mountThreadDepth: 0.55, mountThreadLength: 5.5, mountPinDiameter: 1.8,
  batteryType: 'none', batteryMount: 'screw',
  lithophane: false, lithoSide: 'inner', lithoMin: 0.65, lithoDepth: 2.45, lithoContrast: 1, lithoGamma: 0.9, lithoDiffusion: 75, lithoBlur: 0.8, lithoBorder: 2.5, lithoInvert: false, lithoSmooth: true, lithoAutoLevels: true, lithoDetail: 35,
  lithoLight: 'strip', lithoLightCount: 4, lithoStripWidth: 8, lithoStripDensity: '120', lithoStripLedge: true,
  lithoGap: 5, lithoFit: 'contain', lithoScale: 100, lithoShiftX: 0, lithoShiftY: 0, lithoRotation: 0,
  lithoColor: false, lithoColorSaturation: 1.6, lithoLayerT: 0.75,
  stripCircuit: true, stripColor: '#ffb46b', stripBrightness: 55, stripHeight: 4.5, stripWidthMm: 8, stripDensity: '120', stripVoltage: 5, stripLedge: true,
  largeShadow: false, largeShadowMode: 'auto', largeShadowQuality: 'high',
  ...DEFAULT_IMAGE,
  text: 'TEnew', fontId: 'ptsans', spacing: 3,
};

export const LED_TYPES: { id: LedType; label: string; size: number; note: string }[] = [
  { id: 'smd0603', label: 'SMD 0603', size: 0.8, note: 'Самая чёткая тень' },
  { id: 'smd2835', label: 'SMD 2835', size: 2.2, note: 'Ярче, края мягче' },
  { id: 'led5', label: '5 мм', size: 3.5, note: 'Обычный светодиод с линзой' },
  { id: 'cob', label: 'COB', size: 8, note: 'Очень мягкая, размытая тень' },
  { id: 'custom', label: 'Свой', size: 2, note: 'Задайте размер вручную' },
];

export const DEFAULT_LIGHT: LightSettings = {
  color: '#ffb46b', brightness: 100, ambient: 8, ledType: 'smd0603', ledSize: 0.8, effect: 'steady', wallColor: '#f2eee6',
};

export const TEMPERATURE_PRESETS = [
  { label: 'Свеча', kelvin: '1900 K', color: '#ff8a2a' },
  { label: 'Тёплый', kelvin: '2700 K', color: '#ffb46b' },
  { label: 'Мягкий', kelvin: '3500 K', color: '#ffcf9e' },
  { label: 'Нейтр.', kelvin: '4500 K', color: '#ffe8d2' },
  { label: 'Холодный', kelvin: '6500 K', color: '#eef1ff' },
];

export const COLOR_PRESETS = ['#ff3b3b', '#ff9a1f', '#ffe14d', '#47e27c', '#2fc6ff', '#4d63ff', '#b157ff', '#ff4fc1'];

export const WALL_PRESETS = [
  { label: 'Белая', color: '#f2eee6' },
  { label: 'Бежевая', color: '#e3d2b9' },
  { label: 'Серая', color: '#a3a19c' },
  { label: 'Графит', color: '#55534f' },
  { label: 'Шалфей', color: '#c7d9c8' },
  { label: 'Голубая', color: '#c9d8e8' },
];

/** Keeps dependent dimensions physically consistent. */
export function normalizeSettings(s: Settings): Settings {
  const next = { ...DEFAULT_SETTINGS, ...s };
  next.brushStrokes = sanitizeStrokes(next.brushStrokes);
  // Previous mount presets remain usable; their old shapes are replaced by the modular cylinder.
  if (!['cylinder', 'swivel', 'clip', 'xSquare'].includes(next.lightMount)) next.lightMount = 'cylinder';
  if (!['press', 'thread', 'bayonet', 'pin', 'glue'].includes(next.mountJoint)) next.mountJoint = 'thread';
  if (!['none', 'floorSocket', 'ribs', 'floorScrew'].includes(next.standAnchor)) next.standAnchor = 'floorSocket';
  if (!['none', 'finger', 'dovetail', 'clip', 'screw'].includes(next.wallCornerJoint)) next.wallCornerJoint = 'none';
  if (!['rim', 'snap', 'screw', 'magnet', 'bayonet', 'glue'].includes(next.lidFit)) next.lidFit = 'rim';
  if (next.shape === 'rect' && next.lidFit === 'bayonet') next.lidFit = 'snap';
  next.lidLockCount = Math.max(2, Math.min(8, Math.round(next.lidLockCount)));
  next.lidSnapDepth = Math.max(0.4, Math.min(1.1, next.lidSnapDepth));
  next.cornerTabCount = Math.max(2, Math.min(6, Math.round(next.cornerTabCount)));
  next.ledCubeMount = 'separate';
  next.ledCube = false;
  next.mountThreadPitch = Math.max(0.8, Math.min(2.0, next.mountThreadPitch));
  next.mountThreadDepth = Math.max(0.25, Math.min(0.85, next.mountThreadDepth));
  next.mountThreadLength = Math.max(3.5, Math.min(10, next.mountThreadLength));
  next.mountPinDiameter = Math.max(1.2, Math.min(2.5, next.mountPinDiameter));
  next.xSquareSize = Math.max(8, Math.min(28, next.xSquareSize));
  next.xArmLength = Math.max(6, Math.min(30, next.xArmLength));
  next.xArmWidth = Math.max(2.4, Math.min(8, next.xArmWidth));
  next.xHeight = Math.max(6, Math.min(24, next.xHeight));
  next.cylinderDiameter = Math.max(minCylinderDiameter(next), Math.min(48, next.cylinderDiameter));
  next.cylinderHeight = Math.max(14, Math.min(60, next.cylinderHeight));
  next.capHeight = Math.max(3, Math.min(10, Math.floor((next.cylinderHeight - 4) / 2), next.capHeight));
  next.diffuserWall = Math.max(0.6, Math.min(2, next.diffuserWall));
  next.swivelAngle = Math.max(-60, Math.min(60, next.swivelAngle));
  next.clipWidth = Math.max(8, Math.min(16, next.clipWidth));
  if (!['axial', 'clips', 'wall', 'side'].includes(next.wireRoute)) next.wireRoute = 'axial';
  if (!['bottom', 'left', 'right'].includes(next.wireExit)) next.wireExit = 'bottom';
  next.wireHole = Math.max(0.8, Math.min(4, next.wireHole));
  next.ledSocketDiameter = Math.max(3, Math.min(8, next.ledSocketDiameter));
  next.cableWidth = Math.max(3, Math.min(12, next.cableWidth));
  next.magnetDiameter = Math.max(3, Math.min(14, next.magnetDiameter));
  next.magnetThickness = Math.max(0.5, Math.min(3.5, next.magnetThickness));
  if (next.shape === 'rect' && next.wallJoint === 'bayonet') next.wallJoint = 'snap';
  next.snapDepth = Math.max(next.wallJoint === 'bayonet' ? 0.4 : 0.35, Math.min(next.snapDepth, next.wallJoint === 'bayonet' ? 1.4 : 1.1));
  next.snapPlay = Math.max(0.25, Math.min(0.9, next.snapPlay));
  next.bridgeWidth = Math.max(0.8, Math.min(4, next.bridgeWidth));
  next.webBoost = Math.max(0, Math.min(1.8, next.webBoost));
  next.panelBaseBand = Math.max(0, Math.min(12, next.panelBaseBand));
  if (next.wallJoint === 'magnet') next.thickness = Math.max(next.thickness, magnetSpec(next).minThickness);
  if (next.wallJoint === 'bayonet') next.thickness = Math.max(next.thickness, +(next.snapDepth + 1.3).toFixed(1));
  if (next.wallJoint === 'screw') next.thickness = Math.max(next.thickness, 1.6);
  next.thickness = Math.max(1.2, Math.min(5.0, next.thickness));
  const minBase = next.wallJoint === 'magnet' ? minBoxHeightForMagnet(next) : next.wallJoint === 'snap' ? minBoxHeightForSnap(next) : 14;
  next.baseHeight = Math.max(14, minBase, Math.min(38, next.baseHeight));
  const maxLight = next.largeShadow ? 360 : 150;
  next.lightHeight = Math.max(minimumLightHeight(next), Math.min(maxLight, next.lightHeight));
  next.panelHeight = Math.max(next.baseHeight + 5, Math.min(next.panelHeight, next.lightHeight - 4));
  next.cornerJointHeight = Math.max(14, Math.min(next.panelHeight - 2, Math.min(60, next.cornerJointHeight)));
  if (!next.largeShadow) next.shadowWidth = Math.min(1200, next.shadowWidth);
  const maxCount = maxFastenerCount(next);
  if (maxCount > 0) {
    const minCount = next.shape === 'round' ? 2 : 1;
    next.snapCount = Math.max(minCount, Math.min(maxCount, next.snapCount));
  }
  next.lithoMin = Math.max(0.4, Math.min(1.4, next.lithoMin));
  next.lithoDepth = Math.max(+(next.lithoMin + 0.6).toFixed(2), Math.min(4.0, next.lithoDepth));
  next.lithoGamma = Math.max(0.65, Math.min(1.65, next.lithoGamma));
  next.lithoDiffusion = Math.max(0, Math.min(100, next.lithoDiffusion));
  next.lithoBlur = Math.max(0, Math.min(5, next.lithoBlur));
  next.lithoDetail = Math.max(0, Math.min(100, next.lithoDetail));
  next.lithoColorSaturation = Math.max(0.4, Math.min(2, next.lithoColorSaturation));
  next.lithoLayerT = Math.max(0.35, Math.min(1.2, next.lithoLayerT));
  next.stripBrightness = Math.max(0, Math.min(100, next.stripBrightness));
  next.stripWidthMm = Math.max(5, Math.min(12, next.stripWidthMm));
  next.stripHeight = Math.max(FLOOR_T + 0.6, Math.min(next.baseHeight - next.stripWidthMm - 2, next.stripHeight));
  next.stripVoltage = next.stripVoltage === 12 ? 12 : 5;
  next.lightHeight = Math.max(minimumLightHeight(next), Math.min(maxLight, next.lightHeight));
  if (!/^#[0-9a-f]{6}$/i.test(next.stripColor)) next.stripColor = '#ffb46b';
  next.lithoBorder = Math.max(0, Math.min(8, next.lithoBorder));
  next.lithoStripWidth = Math.max(4, Math.min(12, next.lithoStripWidth));
  const minGap = next.lithoLight === 'strip' && next.lidFit !== 'glue' ? 3.5 : 2;
  const maxGap = next.lithoLight === 'strip'
    ? Math.max(minGap, Math.floor(next.baseHeight - 2.4 - next.lithoStripWidth))
    : Math.max(3, Math.floor(next.baseHeight - 8));
  next.lithoGap = Math.max(minGap, Math.min(next.lithoGap, maxGap));
  next.lithoLightCount = Math.max(2, Math.min(8, Math.round(next.lithoLightCount)));
  next.assemblyMarkDepth = Math.max(0.3, Math.min(1.0, next.assemblyMarkDepth));
  next.ledCubeSize = Math.max(10, Math.min(30, Math.round(next.ledCubeSize)));
  return next;
}
