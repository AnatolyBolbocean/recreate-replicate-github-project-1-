import { DEFAULT_LIGHT, DEFAULT_SETTINGS, normalizeSettings, type LightSettings, type Mode, type Settings } from '../types';
import { fileStem } from './fileName';
import { sanitizeStrokes } from './brush';

export interface PresetSnapshot {
  settings: Settings;
  light: LightSettings;
  mode: Mode;
  fileName: string;
}

export interface Preset extends PresetSnapshot {
  id: string;
  name: string;
  edited: number;
}

export const PRESET_LIMIT = 32;
const STORAGE_KEY = 'shadow-lamp.presets.v1';

const choices: Partial<Record<keyof Settings | keyof LightSettings, readonly string[]>> = {
  shape: ['rect', 'round'], wallJoint: ['snap', 'dovetail', 'screw', 'magnet', 'bayonet', 'none'],
  lightMount: ['cylinder', 'swivel', 'clip', 'xSquare'],
  mountJoint: ['press', 'thread', 'bayonet', 'pin', 'glue'],
  standAnchor: ['none', 'floorSocket', 'ribs', 'floorScrew'],
  wallCornerJoint: ['none', 'finger', 'dovetail', 'clip', 'screw'],
  stripDensity: ['60', '120', 'cob'],
  largeShadowMode: ['auto', 'manual'], largeShadowQuality: ['balanced', 'high'],
  wireRoute: ['axial', 'clips', 'wall', 'side'], wireExit: ['bottom', 'left', 'right'],
  lidFit: ['rim', 'snap', 'screw', 'magnet', 'bayonet', 'glue'], standFit: ['press', 'glue'], batteryType: ['none', 'aa2', 'aaa2', 'aa3', '18650'],
  batteryMount: ['screw', 'clip', 'slot', 'glue'], lithoLight: ['led', 'strip'], lithoFit: ['contain', 'cover', 'stretch'],
  lithoSide: ['inner', 'outer'], assemblyMarkSide: ['inner', 'outer'], ledCubeMount: ['separate', 'integral'],
  lithoStripDensity: ['60', '120', 'cob'], mode: ['silhouette', 'edges'], fontId: ['ptsans', 'roboto', 'montserrat', 'pacifico'],
  ledType: ['smd0603', 'smd2835', 'led5', 'cob', 'custom'], effect: ['steady', 'candle', 'pulse', 'rainbow'],
};

const limits: Partial<Record<keyof Settings | keyof LightSettings, [number, number]>> = {
  baseWidth: [70, 180], baseLength: [70, 200], diameter: [80, 200], baseHeight: [14, 38],
  lightHeight: [44, 360], panelHeight: [19, 356], thickness: [1.2, 5], clearance: [0.05, 0.6],
  shadowWidth: [250, 8000], shiftX: [-1200, 1200], shiftY: [-1200, 1200], rotation: [-180, 180],
  snapCount: [1, 6], cornerGap: [0, 1], cableWidth: [3, 12], wireHole: [0.8, 4], ledSocketDiameter: [3, 8], lithoDetail: [0, 100],
  stripBrightness: [0, 100], stripHeight: [3, 36], stripWidthMm: [5, 12], lithoColorSaturation: [0.4, 2], lithoLayerT: [0.35, 1.2], cylinderDiameter: [10, 48], cylinderHeight: [14, 60], capHeight: [3, 10], diffuserWall: [0.6, 2], swivelAngle: [-60, 60], clipWidth: [8, 16],
  xSquareSize: [8, 28], xArmLength: [6, 30], xArmWidth: [2.4, 8], xHeight: [6, 24],
  mountThreadPitch: [0.8, 2.0], mountThreadDepth: [0.25, 0.85], mountThreadLength: [3.5, 10], mountPinDiameter: [1.2, 2.5],
  lidLockCount: [2, 8], lidSnapDepth: [0.4, 1.1], cornerJointHeight: [14, 60], cornerTabCount: [2, 6],
  threshold: [15, 245], smoothing: [0, 10], brightness: [-100, 200], contrast: [-100, 100], gamma: [0.3, 3],
  sharpen: [0, 100], backgroundTolerance: [5, 90], edgeSensitivity: [5, 100], lineWidth: [1, 10], spacing: [-5, 30],
  lithoContrast: [0.3, 2], lithoScale: [20, 250], lithoShiftX: [-100, 100], lithoShiftY: [-100, 100], lithoRotation: [-180, 180],
  ambient: [0, 60], ledSize: [0.2, 12],
  assemblyMarkDepth: [0.3, 1.0], ledCubeSize: [10, 30],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function restore<T extends Settings | LightSettings>(defaults: T, raw: Record<string, unknown>): T {
  const next = { ...defaults };
  if ('brushStrokes' in next) (next as Settings).brushStrokes = sanitizeStrokes(raw.brushStrokes);
  if ('lightMount' in next && !['cylinder', 'swivel', 'clip', 'xSquare'].includes(String(raw.lightMount))) (next as Settings).lightMount = 'cylinder';
  if ('stripColor' in next && typeof raw.stripColor === 'string' && /^#[0-9a-f]{6}$/i.test(raw.stripColor)) (next as Settings).stripColor = raw.stripColor;
  for (const key of Object.keys(defaults) as (keyof T & (keyof Settings | keyof LightSettings))[]) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    const value = raw[key];
    if (typeof value === 'number' && typeof defaults[key] === 'number' && Number.isFinite(value)) {
      if (key === 'imageRotation' && ![0, 90, 180, 270].includes(value)) continue;
      const [min, max] = limits[key] ?? [-200, 200];
      next[key] = Math.max(min, Math.min(max, value)) as T[typeof key];
    } else if (typeof value === 'boolean' && typeof defaults[key] === 'boolean') {
      next[key] = value as T[typeof key];
    } else if (typeof value === 'string' && typeof defaults[key] === 'string') {
      if (choices[key]?.includes(value)) next[key] = value as T[typeof key];
      if (key === 'text') next[key] = value.slice(0, 32) as T[typeof key];
      if ((key === 'color' || key === 'wallColor' || key === 'stripColor') && /^#[0-9a-f]{6}$/i.test(value)) next[key] = value as T[typeof key];
    }
  }
  return next;
}

export function decodePresets(text: string): Preset[] {
  const saved: unknown = JSON.parse(text);
  if (!isRecord(saved) || saved.version !== 1 || !Array.isArray(saved.presets)) throw new Error('Формат пресетов не распознан.');
  const presets: Preset[] = [];
  for (const entry of saved.presets.slice(0, PRESET_LIMIT)) {
    if (!isRecord(entry) || typeof entry.name !== 'string' || !entry.name.trim() || !isRecord(entry.settings) || !isRecord(entry.light)) {
      throw new Error('В файле есть некорректный пресет.');
    }
    const name = entry.name.trim().slice(0, 48);
    if (presets.some(preset => preset.name.toLowerCase() === name.toLowerCase())) continue;
    const settings = restore(DEFAULT_SETTINGS, entry.settings);
    const light = restore(DEFAULT_LIGHT, entry.light);
    light.brightness = Math.max(10, light.brightness);
    settings.brightness = Math.min(100, settings.brightness);
    const id = typeof entry.id === 'string' && /^[\w-]{1,64}$/.test(entry.id) && !presets.some(p => p.id === entry.id) ? entry.id : makePresetId();
    presets.push({
      id, name, edited: typeof entry.edited === 'number' && Number.isFinite(entry.edited) && entry.edited > 0 && entry.edited <= Date.now() ? entry.edited : Date.now(),
      mode: entry.mode === 'text' ? 'text' : 'photo',
      settings: normalizeSettings(settings), light,
      fileName: fileStem(typeof entry.fileName === 'string' ? entry.fileName : ''),
    });
  }
  return presets;
}

export function makePresetId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function encodePresets(presets: Preset[]): string {
  return JSON.stringify({ version: 1, presets }, null, 2);
}

export function readPresets(): Preset[] {
  try { return decodePresets(localStorage.getItem(STORAGE_KEY) ?? '{"version":1,"presets":[]}'); }
  catch { return []; }
}

export function writePresets(presets: Preset[]) {
  localStorage.setItem(STORAGE_KEY, encodePresets(presets));
}