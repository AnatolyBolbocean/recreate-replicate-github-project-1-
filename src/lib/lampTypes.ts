export type LampShape = 'rect' | 'round';
export type Side = 'top' | 'right' | 'bottom' | 'left' | 'tube';
export type WallJoint = 'snap' | 'dovetail' | 'screw' | 'magnet' | 'bayonet' | 'none';
export type LidFit = 'rim' | 'snap' | 'screw' | 'magnet' | 'bayonet' | 'glue';
export type StandFit = 'press' | 'glue';
export type StandAnchor = 'none' | 'floorSocket' | 'ribs' | 'floorScrew';
export type WallCornerJoint = 'none' | 'finger' | 'dovetail' | 'clip' | 'screw';
export type MountJoint = 'press' | 'thread' | 'bayonet' | 'pin' | 'glue';
export type BatteryType = 'none' | 'aa2' | 'aaa2' | 'aa3' | '18650';
export type BatteryMount = 'screw' | 'clip' | 'slot' | 'glue';
export type LithoFit = 'contain' | 'cover' | 'stretch';
export type LithoLight = 'led' | 'strip';
export type LithoSide = 'inner' | 'outer';
export type StripDensity = '60' | '120' | 'cob';
export type MarkSide = 'inner' | 'outer';
export type LedCubeMount = 'separate' | 'integral';
export type LightMount = 'cylinder' | 'swivel' | 'clip' | 'xSquare';
export type WireRoute = 'axial' | 'clips' | 'wall' | 'side';
export type WireExit = 'bottom' | 'left' | 'right';
export type LargeShadowMode = 'auto' | 'manual';
export type LargeShadowQuality = 'balanced' | 'high';
export const LIGHT_MOUNTS: { id: LightMount; label: string; hint: string }[] = [
  { id: 'cylinder', label: 'Цилиндр · 3 части', hint: 'Верхняя и нижняя крышки + отдельный цилиндр-рассеиватель. Три STL, посадка с зазором.' },
  { id: 'xSquare', label: 'X-квадрат', hint: 'X-образное крепление с квадратом в центре — на 4 плоские грани квадрата клеятся светодиоды или отрезки ленты.' },
  { id: 'swivel', label: 'Поворотный LED', hint: 'Поворотная головка с гнездом для LED и осью M3. Можно направить свет, не меняя стойку.' },
  { id: 'clip', label: 'Пружинная клипса', hint: 'Гибкие губки удерживают плату или отрезок ленты без клея. Печатается отдельно от стойки.' },
];
export const MOUNT_JOINTS: { id: MountJoint; label: string; hint: string }[] = [
  { id: 'thread', label: 'Резьба', hint: 'Вкручивается в верх стойки по 3D-печатной резьбе.' },
  { id: 'press', label: 'Плотная', hint: 'Прямая посадка с трением.' },
  { id: 'bayonet', label: 'Байонет', hint: 'Штифты на стойке и Г-образные пазы: наденьте и поверните.' },
  { id: 'pin', label: 'Штифт/винт', hint: 'Поперечное отверстие под штифт или винт M2.' },
  { id: 'glue', label: 'На клей', hint: 'Свободная посадка под вклейку.' },
];

export interface LampSettings {
  shape: LampShape;
  shadowWidth: number;
  shiftX: number;
  shiftY: number;
  rotation: number;
  baseWidth: number;
  baseLength: number;
  diameter: number;
  baseHeight: number;
  lightHeight: number;
  panelHeight: number;
  thickness: number;
  connect: boolean;
  bridgeWidth: number;
  webBoost: number;
  panelBaseBand: number;
  cornerGap: number;
  wallJoint: WallJoint;
  snapCount: number;
  /** Hook engagement for snaps / pin height for the bayonet, mm. */
  snapDepth: number;
  /** Sliding clearance for the snap jaws and pocket, independent of the lid. */
  snapPlay: number;
  /** Neodymium disc magnet diameter, mm. */
  magnetDiameter: number;
  /** Neodymium disc magnet thickness, mm. */
  magnetThickness: number;
  clearance: number;
  lidFit: LidFit;
  lidLockCount: number;
  lidSnapDepth: number;
  standFit: StandFit;
  standAnchor: StandAnchor;
  wallCornerJoint: WallCornerJoint;
  cornerJointHeight: number;
  cornerTabCount: number;
  keyholes: boolean;
  cableNotch: boolean;
  cableWidth: number;
  /** Recessed assembly numerals (1–4) on the box and matching walls. */
  assemblyMarks: boolean;
  assemblyMarkDepth: number;
  assemblyMarkSide: MarkSide;
  /** Cube mounted at the tip of the light stand for gluing LED strip segments. */
  ledCube: boolean;
  ledCubeSize: number;
  ledCubeMount: LedCubeMount;
  lightMount: LightMount;
  /** Diameter of the continuous wire channel through stand and mount, mm. */
  wireHole: number;
  wireRoute: WireRoute;
  wireExit: WireExit;
  ledSocketDiameter: number;
  cylinderDiameter: number;
  cylinderHeight: number;
  capHeight: number;
  diffuserWall: number;
  swivelAngle: number;
  clipWidth: number;
  xSquareSize: number;
  xArmLength: number;
  xArmWidth: number;
  xHeight: number;
  mountJoint: MountJoint;
  mountThreadPitch: number;
  mountThreadDepth: number;
  mountThreadLength: number;
  mountPinDiameter: number;
  batteryType: BatteryType;
  batteryMount: BatteryMount;
  lithophane: boolean;
  /** Which face of the lid carries the relief: inner (smooth front) or outer (tactile front). */
  lithoSide: LithoSide;
  /** Minimum total thickness of the lithophane plate (brightest areas), mm. */
  lithoMin: number;
  /** Maximum total thickness of the lithophane plate (darkest areas), mm. */
  lithoDepth: number;
  lithoContrast: number;
  lithoGamma: number;
  lithoDiffusion: number;
  /** Independent Gaussian smoothing for the lithophane relief (0..5). */
  lithoBlur: number;
  /** Solid frame border around the edge of the lithophane lid, mm. */
  lithoBorder: number;
  lithoInvert: boolean;
  lithoSmooth: boolean;
  lithoAutoLevels: boolean;
  lithoDetail: number;
  lithoLight: LithoLight;
  /** Number of individual LEDs when lithoLight === 'led'. */
  lithoLightCount: number;
  /** Width of the perimeter LED strip, mm. */
  lithoStripWidth: number;
  /** LED density of the perimeter strip. */
  lithoStripDensity: StripDensity;
  /** Print an inner alignment ledge under the perimeter LED strip. */
  lithoStripLedge: boolean;
  /** Distance from the underside of the lid to the top of the strip / LED tips, mm. */
  lithoGap: number;
  lithoFit: LithoFit;
  /** Image size on the lid, percent of the fitted size. */
  lithoScale: number;
  lithoShiftX: number;
  lithoShiftY: number;
  lithoRotation: number;
  /** Colour lithophane: three separately printed CMY filter layers under the lid. */
  lithoColor: boolean;
  lithoColorSaturation: number;
  lithoLayerT: number;
  /** Independent LED strip loop at the bottom of the box, simulated as a second light source. */
  stripCircuit: boolean;
  stripColor: string;
  stripBrightness: number;
  stripHeight: number;
  stripWidthMm: number;
  stripDensity: StripDensity;
  stripVoltage: 5 | 12;
  stripLedge: boolean;
  largeShadow: boolean;
  largeShadowMode: LargeShadowMode;
  largeShadowQuality: LargeShadowQuality;
}

export interface LargeShadowRecommendation {
  lightHeight: number;
  panelHeight: number;
  targetWidth: number;
  targetHeight: number;
  projectedSpan: number;
  bodySpan: number;
  scale: number;
  patternBand: number;
}

/** Pin-hole projection: projected span = body span × light height / (light height − panel height). */
export function recommendLargeShadow(s: LampSettings, targetWidth: number, targetHeight: number): LargeShadowRecommendation {
  const rad = (s.rotation * Math.PI) / 180;
  const rotW = Math.abs(Math.cos(rad)) * targetWidth + Math.abs(Math.sin(rad)) * targetHeight;
  const rotH = Math.abs(Math.sin(rad)) * targetWidth + Math.abs(Math.cos(rad)) * targetHeight;
  const needX = rotW / 2 + Math.abs(s.shiftX);
  const needY = rotH / 2 + Math.abs(s.shiftY);
  const inset = s.thickness + s.clearance;
  const bodySpan = s.shape === 'round' ? s.diameter : Math.max(s.baseWidth, s.baseLength);
  const bodyClear = Math.max(1, bodySpan - 2 * inset);

  let requiredScale: number;
  if (s.shape === 'round') {
    const rAvail = Math.max(10, s.diameter / 2 - inset);
    requiredScale = Math.hypot(needX, needY) / rAvail;
  } else {
    const axAvail = Math.max(10, s.baseWidth / 2 - inset);
    const ayAvail = Math.max(10, s.baseLength / 2 - inset);
    requiredScale = Math.max(needX / axAvail, needY / ayAvail);
  }
  const scale = Math.max(1.2, requiredScale * 1.08);
  const lightHeight = Math.max(s.baseHeight + 50, Math.min(360, Math.ceil(scale * 11 + s.baseHeight)));
  const panelHeight = Math.max(s.baseHeight + 8, Math.min(lightHeight - 4, Math.ceil(lightHeight * (1 - 1 / scale))));
  const actualScale = lightHeight / Math.max(1, lightHeight - panelHeight);
  return {
    lightHeight,
    panelHeight,
    targetWidth,
    targetHeight,
    projectedSpan: bodyClear * actualScale,
    bodySpan: bodyClear,
    scale: actualScale,
    patternBand: Math.max(0, panelHeight - s.baseHeight - s.panelBaseBand),
  };
}

export interface PanelSpec {
  side: Side;
  title: string;
  /** Length of the panel along u (unrolled for the tube). */
  width: number;
  /** Distance from the lamp axis to the outer face. */
  radius: number;
  periodic: boolean;
  uStart: number;
}

/** Fixed construction dimensions, mm. */
export const WALL_T = 2.4;
export const FLOOR_T = 2.4;
export const LID_T = 2;
export const STAND_R = 3;
export const STAND_HOLE = 1.2;
export const FLANGE_R = 6.5;
export const FLANGE_T = 1.6;
/** The LED sits this far above the stand on thin wires (when LED cube is disabled). */
export const LED_GAP = 15;
export const PIN_R = 1.6;
export const BAYONET_TRAVEL = 10;
export const RIM_W = 1.2;
export const RIM_H = 3;
export const SCREW_HOLE = 2.5;
export const SCREW_HEAD = 4.7;

export interface MagnetPreset {
  id: string;
  d: number;
  t: number;
  label: string;
}

export const MAGNET_PRESETS: MagnetPreset[] = [
  { id: '4x1', d: 4, t: 1, label: 'Ø4×1' },
  { id: '5x1', d: 5, t: 1, label: 'Ø5×1' },
  { id: '5x2', d: 5, t: 2, label: 'Ø5×2' },
  { id: '6x1', d: 6, t: 1, label: 'Ø6×1' },
  { id: '6x2', d: 6, t: 2, label: 'Ø6×2' },
  { id: '6x3', d: 6, t: 3, label: 'Ø6×3' },
  { id: '8x2', d: 8, t: 2, label: 'Ø8×2' },
  { id: '8x3', d: 8, t: 3, label: 'Ø8×3' },
  { id: '10x2', d: 10, t: 2, label: 'Ø10×2' },
];

/** Retained cantilever snap-lock geometry (mm). */
export const SNAP = {
  tongue: 10,
  slit: 1.0,
  hook: 8,
  ramp: 2.6,
  land: 2.0,
  rootInset: 1.2,
  jawInner: 6.2,
  jawWidth: 4.4,
  jawBaseH: 2.4,
  jawThick: 2.0,
} as const;

export function jointType(s: LampSettings): WallJoint {
  return s.wallJoint === 'bayonet' && s.shape === 'rect' ? 'snap' : s.wallJoint;
}

export function magnetSpec(s: LampSettings) {
  const d = Math.max(3, Math.min(14, s.magnetDiameter));
  const t = Math.max(0.5, Math.min(3.5, s.magnetThickness));
  const pocketD = +(d + Math.max(0.2, s.clearance + 0.1)).toFixed(2);
  const pocketDepth = +(t + 0.15).toFixed(2);
  const minThickness = +(t + 0.9).toFixed(1);
  const needsBoss = WALL_T - pocketDepth < 1.2;
  const bossR = pocketD / 2 + 1.5;
  const bossDepth = needsBoss ? +(pocketDepth + 1.2).toFixed(2) : WALL_T;
  const label = `Ø${Number(d.toFixed(1))} × ${Number(t.toFixed(1))} мм`;
  return { d, t, pocketD, pocketDepth, minThickness, needsBoss, bossR, bossDepth, label };
}

export function panelSpecs(s: LampSettings): PanelSpec[] {
  if (s.shape === 'round') {
    const radius = s.diameter / 2;
    return [{ side: 'tube', title: 'Цилиндр', width: 2 * Math.PI * radius, radius, periodic: true, uStart: 0 }];
  }
  const a = s.baseWidth / 2, b = s.baseLength / 2;
  return [
    { side: 'top', title: 'Верхняя', width: s.baseWidth, radius: b, periodic: false, uStart: -a },
    { side: 'right', title: 'Правая', width: s.baseLength, radius: a, periodic: false, uStart: -b },
    { side: 'bottom', title: 'Нижняя', width: s.baseWidth, radius: b, periodic: false, uStart: -a },
    { side: 'left', title: 'Левая', width: s.baseLength, radius: a, periodic: false, uStart: -b },
  ];
}

/**
 * Bottom and right panel-local x runs opposite to the world "along" axis so the
 * exported flat piece (outer side on the bed) is not a mirror image. The 3D
 * placement compensates, so the assembled model and shadow stay identical.
 */
export function panelFlipped(side: Side): boolean {
  return side === 'bottom' || side === 'right';
}

/** Inner face = outer face scaled toward the LED by this ratio (thickness follows the rays). */
export function innerRatio(spec: PanelSpec, s: LampSettings): number {
  return (spec.radius - s.thickness) / spec.radius;
}

/** Lowest world height of the panel's inner face (the inner face is lifted along the rays). */
export function innerBottom(spec: PanelSpec, s: LampSettings): number {
  return s.lightHeight * (1 - innerRatio(spec, s));
}

/** Maximum innerBottom across all panels (used for minimum box height checks). */
export function maxInnerBottom(s: LampSettings): number {
  return Math.max(...panelSpecs(s).map(spec => innerBottom(spec, s)));
}

/** Wall point lit through panel point (u, z). */
export function projectToWall(spec: PanelSpec, s: LampSettings, u: number, z: number): [number, number] {
  const f = s.lightHeight / (s.lightHeight - z);
  const r = spec.radius;
  switch (spec.side) {
    case 'top': return [u * f, r * f];
    case 'bottom': return [u * f, -r * f];
    case 'right': return [r * f, u * f];
    case 'left': return [-r * f, u * f];
    case 'tube': {
      const angle = u / r;
      return [r * f * Math.cos(angle), r * f * Math.sin(angle)];
    }
  }
}

/** Outer dimensions of the box the walls sit around. */
export function boxSize(s: LampSettings) {
  const inset = s.thickness + s.clearance;
  return {
    ax: s.baseWidth / 2 - inset,
    ay: s.baseLength / 2 - inset,
    r: s.diameter / 2 - inset,
  };
}

/** Inner perimeter length available for the bottom LED strip, mm. */
export function innerPerimeter(s: LampSettings): number {
  const box = boxSize(s);
  return s.shape === 'round' ? 2 * Math.PI * Math.max(10, box.r - WALL_T) : 4 * ((box.ax - WALL_T) + (box.ay - WALL_T));
}

/** Geometry and electrical estimate for the bottom strip circuit. */
export function stripCircuitSpec(s: LampSettings) {
  const length = innerPerimeter(s);
  const pitch = s.stripDensity === '60' ? 1000 / 60 : s.stripDensity === '120' ? 1000 / 120 : 4;
  const leds = s.stripDensity === 'cob' ? Math.max(40, Math.round(length / pitch)) : Math.max(6, Math.round(length / pitch));
  const wattsPerMeter = s.stripDensity === '60' ? 4.8 : s.stripDensity === '120' ? 9.6 : 12;
  const watts = (length / 1000) * wattsPerMeter * (s.stripBrightness / 100);
  const current = watts / s.stripVoltage;
  const supply = Math.max(0.5, Math.ceil(current * 1.35 * 2) / 2);
  const z0 = Math.max(FLOOR_T + 0.6, Math.min(s.stripHeight, s.baseHeight - s.stripWidthMm - 2));
  return { length, leds, watts, current, supply, z0, z1: z0 + s.stripWidthMm, width: s.stripWidthMm, pitch };
}

export function cableNotchHeight(s: LampSettings): number {
  return Math.max(3, Math.min(6, s.baseHeight - 6));
}

/** Effective world Z where the stand begins (anchored on the floor or just below the lid). */
export function standStart(s: LampSettings): number {
  if (s.standAnchor === 'floorScrew') return FLOOR_T;
  if (s.standAnchor === 'floorSocket' || s.standAnchor === 'ribs') return FLOOR_T + 1.0;
  return s.standFit === 'press' ? s.baseHeight - FLANGE_T : s.baseHeight - 4;
}

/** Whether the lid carries an inner locating rim. */
export function lidHasRim(s: LampSettings): boolean {
  return s.lidFit !== 'glue';
}

/** Depth of the lid's inner rim extending into the box, mm. */
export function lidRimHeight(s: LampSettings): number {
  if (s.lidFit === 'glue') return 0;
  if (s.lidFit === 'snap') return 5.2;
  if (s.lidFit === 'bayonet') return 5.8;
  return RIM_H;
}

export function effectiveLidFit(s: LampSettings): LidFit {
  return s.lidFit === 'bayonet' && s.shape === 'rect' ? 'snap' : s.lidFit;
}

export interface LidLock {
  x: number;
  y: number;
  /** Outward unit normal in XY pointing toward the box wall. */
  nx: number;
  ny: number;
  /** Rotation angle of the outward normal in radians. */
  angle: number;
  side: Side;
}

/** Lock positions around the lid perimeter for snaps, screws, magnets or bayonet pins. */
export function lidLockPositions(s: LampSettings): LidLock[] {
  const fit = effectiveLidFit(s);
  if (fit === 'rim' || fit === 'glue') return [];
  const box = boxSize(s);
  const count = Math.max(2, Math.min(8, Math.round(s.lidLockCount)));
  if (s.shape === 'round') {
    const r = box.r - WALL_T - s.clearance;
    return Array.from({ length: count }, (_, i) => {
      const a = Math.PI / 4 + (i * Math.PI * 2) / count;
      const nx = Math.cos(a), ny = Math.sin(a);
      return { x: nx * r, y: ny * r, nx, ny, angle: a, side: 'tube' as Side };
    });
  }
  const ix = box.ax - WALL_T - s.clearance;
  const iy = box.ay - WALL_T - s.clearance;
  if (fit === 'screw' || fit === 'magnet') {
    // Prefer the 4 inside corners first, then edge midpoints up to 8.
    const inset = fit === 'screw' ? 3.8 : 4.2;
    const cx = Math.max(6, ix - inset), cy = Math.max(6, iy - inset);
    const list: LidLock[] = [
      { x: -cx, y: cy, nx: -1, ny: 0, angle: Math.PI, side: 'left' },
      { x: cx, y: cy, nx: 1, ny: 0, angle: 0, side: 'right' },
      { x: cx, y: -cy, nx: 1, ny: 0, angle: 0, side: 'right' },
      { x: -cx, y: -cy, nx: -1, ny: 0, angle: Math.PI, side: 'left' },
      { x: 0, y: cy, nx: 0, ny: 1, angle: Math.PI / 2, side: 'top' },
      { x: 0, y: -cy, nx: 0, ny: -1, angle: -Math.PI / 2, side: 'bottom' },
      { x: -cx, y: 0, nx: -1, ny: 0, angle: Math.PI, side: 'left' },
      { x: cx, y: 0, nx: 1, ny: 0, angle: 0, side: 'right' },
    ];
    if (count === 2) return [list[4], list[5]];
    return list.slice(0, count);
  }
  // Snap tabs along the 4 straight sides.
  const all: LidLock[] = [
    { x: 0, y: iy, nx: 0, ny: 1, angle: Math.PI / 2, side: 'top' },
    { x: 0, y: -iy, nx: 0, ny: -1, angle: -Math.PI / 2, side: 'bottom' },
    { x: -ix, y: 0, nx: -1, ny: 0, angle: Math.PI, side: 'left' },
    { x: ix, y: 0, nx: 1, ny: 0, angle: 0, side: 'right' },
    { x: -ix * 0.5, y: iy, nx: 0, ny: 1, angle: Math.PI / 2, side: 'top' },
    { x: ix * 0.5, y: iy, nx: 0, ny: 1, angle: Math.PI / 2, side: 'top' },
    { x: -ix * 0.5, y: -iy, nx: 0, ny: -1, angle: -Math.PI / 2, side: 'bottom' },
    { x: ix * 0.5, y: -iy, nx: 0, ny: -1, angle: -Math.PI / 2, side: 'bottom' },
  ];
  if (count === 2) return [all[0], all[1]];
  if (count === 6) return [all[2], all[3], all[4], all[5], all[6], all[7]];
  return all.slice(0, count);
}

/** Vertical span and finger count for wall-to-wall corner joints on rectangular lamps. */
export function cornerJointBand(s: LampSettings) {
  const z0 = 2.0;
  const z1 = Math.max(z0 + 8, Math.min(s.panelHeight - 2, s.cornerJointHeight));
  const tabs = Math.max(2, Math.min(6, Math.round(s.cornerTabCount)));
  const bands = tabs * 2;
  const bandH = (z1 - z0) / bands;
  return { z0, z1, tabs, bands, bandH };
}

/** Thread dimensions for mount-to-stand screw connection, keeping safe radial walls. */
export function mountThreadSpec(s: LampSettings) {
  const depth = Math.max(0.25, Math.min(0.85, s.mountThreadDepth));
  const pitch = Math.max(0.8, Math.min(2.0, s.mountThreadPitch));
  const socketDepth = mountSocketDepth(s);
  const length = Math.max(2.6, Math.min(s.mountThreadLength, socketDepth));
  const majorR = STAND_R + depth * 0.45;
  const minorR = Math.max(wireHoleRadius(s) + 0.75, STAND_R - depth * 0.55);
  return { pitch, depth: majorR - minorR, length, majorR, minorR };
}

/** Minimum outer diameter (mm) for the 3-part cylinder so the stand socket keeps a printable wall. */
export function minCylinderDiameter(s: LampSettings): number {
  const threadExtra = s.mountJoint === 'thread' ? Math.min(0.45, s.mountThreadDepth * 0.5) : 0;
  const socket = STAND_R + threadExtra + Math.max(0.08, s.clearance * 0.5);
  return Math.max(10, Math.ceil((socket + 0.9 + 0.6 + s.clearance) * 2));
}

/** The three-piece cylinder uses the same bore/fit dimensions for all end caps. */
export function cylinderDimensions(s: LampSettings) {
  const diameter = Math.max(minCylinderDiameter(s), s.cylinderDiameter);
  const height = s.cylinderHeight;
  const cap = Math.min(s.capHeight, Math.floor((height - 4) / 2));
  const overlap = +Math.min(2.5, Math.max(1.0, cap - 1.2)).toFixed(2);
  const sleeveHeight = height - cap * 2;
  const threadExtra = s.mountJoint === 'thread' ? Math.min(0.45, s.mountThreadDepth * 0.5) : 0;
  const socket = STAND_R + threadExtra + Math.max(0.08, s.clearance * 0.5);
  const maxDiffuser = Math.max(0.6, +(diameter / 2 - socket - 0.9 - s.clearance).toFixed(2));
  const diffuserWall = Math.min(s.diffuserWall, maxDiffuser);
  const tongueRadius = diameter / 2 - diffuserWall - s.clearance;
  return { diameter, height, cap, overlap, sleeveHeight, tongueRadius, diffuserWall };
}

export function mountHeight(s: LampSettings): number {
  if (s.lightMount === 'cylinder') return s.cylinderHeight;
  if (s.lightMount === 'xSquare') return s.xHeight;
  if (s.lightMount === 'swivel') return 20;
  return 16;
}
export function minimumLightHeight(s: LampSettings): number {
  return Math.max(
    s.baseHeight + 30,
    s.lightMount === 'cylinder'
      ? s.baseHeight + s.cylinderHeight / 2 + 8
      : s.lightMount === 'xSquare'
        ? s.baseHeight + s.xHeight / 2 + 8
        : s.baseHeight + 30,
  );
}
export function mountCenterOffset(s: LampSettings): number {
  if (s.lightMount === 'cylinder') return s.cylinderHeight / 2;
  if (s.lightMount === 'xSquare') return s.xHeight / 2;
  if (s.lightMount === 'swivel') return 13;
  return 10;
}
export function hasLightMount(s: LampSettings): boolean { return Boolean(s.lightMount); }
export function wireHoleRadius(s: LampSettings): number { return Math.max(0.4, Math.min(2, s.wireHole / 2)); }
export function mountLabel(s: LampSettings): string { return LIGHT_MOUNTS.find(m => m.id === s.lightMount)?.label ?? 'Цилиндр · 3 части'; }

/** Depth of the stand socket, leaving at least 1.2 mm of material above the socket. */
export function mountSocketDepth(s: LampSettings): number {
  if (s.lightMount === 'cylinder') {
    const d = cylinderDimensions(s);
    const maxCap = Math.max(2.2, d.cap + d.overlap - 1.2);
    return +Math.min(s.mountJoint === 'thread' ? Math.max(6, s.mountThreadLength) : 6, maxCap).toFixed(2);
  }
  if (s.lightMount === 'xSquare') {
    const maxH = Math.max(2.8, s.xHeight - 1.6);
    return +Math.min(s.mountJoint === 'thread' ? s.mountThreadLength : 6, maxH).toFixed(2);
  }
  if (s.lightMount === 'swivel') return +Math.min(s.mountJoint === 'thread' ? s.mountThreadLength : 4.5, 6.5).toFixed(2);
  return 4.5;
}
export const ledCubeSocketDepth = mountSocketDepth;
export function mountBottomZ(s: LampSettings): number { return s.lightHeight - mountCenterOffset(s); }
export const ledCubeBottomZ = mountBottomZ;
export function standTopZ(s: LampSettings): number { return mountBottomZ(s) + mountSocketDepth(s) - 0.3; }

export type FastenerKind = 'snap' | 'dovetail' | 'screw' | 'magnet' | 'pin';

export interface Fastener {
  kind: FastenerKind;
  spec: PanelSpec;
  /** Rect: position along the face (world mm). Tube: angle in radians. */
  along: number;
  /** World height of the centre (screws, magnets, pins). */
  z: number;
}

/** Width of the feature along the face, used to keep fasteners apart from edges and the cable. */
export function fastenerWidth(kind: FastenerKind, s: LampSettings): number {
  switch (kind) {
    case 'snap': return s.shape === 'round' ? SNAP.tongue + 2 * SNAP.slit + 2 : 2 * (SNAP.jawInner + SNAP.jawWidth + s.snapPlay) + 2;
    case 'dovetail': return 8;
    case 'screw': return 8.5;
    case 'magnet': return magnetSpec(s).pocketD + 4;
    case 'pin': return BAYONET_TRAVEL + 2 * PIN_R + 4;
  }
}

export function pinHeight(s: LampSettings): number {
  return Math.max(PIN_R + 4, s.baseHeight * 0.5);
}

/** Center height for magnet pockets so the pocket & any inner boss clear both floor/innerBottom and lid rim. */
export function magnetCenterZ(spec: PanelSpec, s: LampSettings): number {
  const m = magnetSpec(s);
  const low = Math.max(FLOOR_T + 0.8, innerBottom(spec, s) + 1.0) + m.pocketD / 2;
  const topLimit = m.needsBoss && s.lidFit === 'rim' ? s.baseHeight - RIM_H - 0.5 - m.bossR : s.baseHeight - 1.2 - m.pocketD / 2;
  if (topLimit <= low) return (Math.max(FLOOR_T + 0.6, innerBottom(spec, s) + 0.8) + s.baseHeight - 1.0) / 2;
  return (low + topLimit) / 2;
}

/** Minimum box height needed for the chosen magnet size so pockets and bosses don't clip the rim. */
export function minBoxHeightForMagnet(s: LampSettings): number {
  const m = magnetSpec(s);
  const bottom = Math.max(FLOOR_T + 0.8, maxInnerBottom(s) + 1.0);
  const topPad = m.needsBoss && s.lidFit === 'rim' ? RIM_H + 0.8 + (m.bossR - m.pocketD / 2) : 1.5;
  return Math.ceil(bottom + m.pocketD + topPad);
}

/** Height of the retaining outer jaws for rectangular snap joints. */
export function snapJawHeight(s: LampSettings): number {
  return Math.min(s.baseHeight - 1, Math.max(8, s.baseHeight * 0.64, maxInnerBottom(s) + 4));
}

export function minBoxHeightForSnap(s: LampSettings): number {
  return Math.ceil(maxInnerBottom(s) + 15);
}

/** Shared dimensions for the removable tongue, pocket and unrolled preview. */
export function snapProfile(spec: PanelSpec, s: LampSettings) {
  const bottom = innerBottom(spec, s);
  const play = s.snapPlay;
  const entry = bottom + 1.65;
  const tooth = entry + SNAP.ramp;
  const lock = tooth + SNAP.land;
  return {
    play, entry, tooth, lock,
    cam: Math.min(SNAP.land - 0.35, 0.3 + s.snapDepth * 1.05),
    root: Math.max(lock + 3.5, s.baseHeight - SNAP.rootInset),
    access: entry - 0.28,
    notchTop: SNAP.jawBaseH + play * 0.7,
    beam: Math.min(1.45, s.thickness),
  };
}

/** Maximum number of non-overlapping fasteners per face (or around the cylinder). */
export function maxFastenerCount(s: LampSettings): number {
  const joint = jointType(s);
  if (joint === 'none') return 0;
  const kind: FastenerKind = joint === 'bayonet' ? 'pin' : joint;
  const width = fastenerWidth(kind, s);
  const box = boxSize(s);
  if (s.shape === 'round') {
    const circ = 2 * Math.PI * box.r;
    return Math.max(2, Math.min(6, Math.floor(circ / (width + 6))));
  }
  const shortestFace = 2 * Math.min(box.ax, box.ay) - 8;
  return Math.max(1, Math.min(4, Math.floor(shortestFace / (width + 3))));
}

/** Places non-overlapping fastener positions along a single rectangular face. */
function rectFacePositions(faceHalf: number, requested: number, width: number, cableKeepOut: number): number[] {
  const usable = Math.max(0, faceHalf - width / 2 - 4);
  if (usable <= 0) return cableKeepOut > 0 ? [] : [0];
  const minStep = width + 2;
  const maxFit = Math.max(1, Math.floor((2 * usable) / minStep) + 1);
  const count = Math.max(1, Math.min(requested, maxFit));

  if (count === 1) {
    if (cableKeepOut <= 0) return [0];
    return usable >= cableKeepOut ? [cableKeepOut] : [];
  }
  const span = Math.min(usable, Math.max(usable * 0.8, ((count - 1) * minStep) / 2));
  const raw = Array.from({ length: count }, (_, i) => -span + (i * 2 * span) / (count - 1));
  if (cableKeepOut <= 0) return raw;

  // Push any station near the cable notch out of the keep-out zone and drop collisions.
  const shifted = raw.map(p => (Math.abs(p) < cableKeepOut ? (p < 0 ? -cableKeepOut : cableKeepOut) : p))
    .map(p => Math.max(-usable, Math.min(usable, p)));
  const clean: number[] = [];
  for (const p of shifted) {
    if (Math.abs(p) < cableKeepOut - 0.01) continue;
    if (clean.every(other => Math.abs(other - p) >= minStep)) clean.push(p);
  }
  return clean.length ? clean : (usable >= cableKeepOut ? [-usable, usable].filter(p => Math.abs(p) >= cableKeepOut) : []);
}

export function fasteners(s: LampSettings): Fastener[] {
  const joint = jointType(s);
  if (joint === 'none') return [];
  const kind: FastenerKind = joint === 'bayonet' ? 'pin' : joint;
  const width = fastenerWidth(kind, s);
  const box = boxSize(s);
  const result: Fastener[] = [];
  for (const spec of panelSpecs(s)) {
    const z = kind === 'pin' ? pinHeight(s) : kind === 'magnet' ? magnetCenterZ(spec, s) : s.baseHeight * 0.5;
    if (spec.periodic) {
      const count = Math.max(2, Math.min(maxFastenerCount(s), Math.round(s.snapCount)));
      for (let i = 0; i < count; i++) {
        // Offset each periodic fastener pattern from the selected cable exit.
        const exitAngle = s.wireExit === 'bottom' ? 1.5 * Math.PI : s.wireExit === 'right' ? 0 : Math.PI;
        const angle = (exitAngle + Math.PI / count + (i * 2 * Math.PI) / count) % (2 * Math.PI);
        result.push({ kind, spec, along: angle, z });
      }
      continue;
    }
    const faceHalf = spec.side === 'top' || spec.side === 'bottom' ? box.ax : box.ay;
    const cableKeepOut = s.cableNotch && spec.side === s.wireExit ? s.cableWidth / 2 + s.clearance + width / 2 + 2.5 : 0;
    const positions = rectFacePositions(faceHalf, Math.round(s.snapCount), width, cableKeepOut);
    for (const along of positions) result.push({ kind, spec, along, z });
  }
  return result;
}

/* ----------------------------------------------------- assembly numerals */

/**
 * Simple single-polygon CCW outlines for digits 1–4 in [0..0.68] × [0..1.0].
 * Open-top "4" avoids tiny fragile inner islands and keeps CSG subtraction clean.
 */
export const DIGIT_POLYGONS: Record<1 | 2 | 3 | 4, [number, number][]> = {
  1: [
    [0.10, 0.00], [0.58, 0.00], [0.58, 0.18], [0.46, 0.18], [0.46, 1.00],
    [0.28, 1.00], [0.10, 0.79], [0.10, 0.61], [0.26, 0.78], [0.26, 0.18], [0.10, 0.18],
  ],
  2: [
    [0.00, 0.00], [0.68, 0.00], [0.68, 0.19], [0.20, 0.19], [0.20, 0.42],
    [0.68, 0.42], [0.68, 1.00], [0.00, 1.00], [0.00, 0.81], [0.48, 0.81],
    [0.48, 0.60], [0.00, 0.60],
  ],
  3: [
    [0.00, 0.00], [0.68, 0.00], [0.68, 1.00], [0.00, 1.00], [0.00, 0.81],
    [0.48, 0.81], [0.48, 0.59], [0.14, 0.59], [0.14, 0.41], [0.48, 0.41],
    [0.48, 0.19], [0.00, 0.19],
  ],
  4: [
    [0.48, 0.00], [0.68, 0.00], [0.68, 1.00], [0.48, 1.00], [0.48, 0.57],
    [0.20, 0.57], [0.20, 1.00], [0.00, 1.00], [0.00, 0.38], [0.48, 0.38],
  ],
};

export const DIGIT_ASPECT = 0.68;

export interface AssemblyMark {
  digit: 1 | 2 | 3 | 4;
  spec: PanelSpec;
  /** Rect: position along the face (mm). Tube: angle in radians. */
  along: number;
  /** Center height of the digit (world Z, mm). */
  z: number;
  /** Height and width of the digit, mm. */
  height: number;
  width: number;
}

/** Clamped safe recess depth on the box wall or a shade panel (never breaks through). */
export function safeMarkDepth(s: LampSettings, target: 'box' | 'panel'): number {
  const max = target === 'box' ? WALL_T - 1.0 : Math.max(0.25, s.thickness - 0.75);
  return Math.max(0.25, Math.min(s.assemblyMarkDepth, max));
}

/** Finds obstacle-free positions for recessed assembly digits on the box and each wall. */
export function assemblyMarks(s: LampSettings): AssemblyMark[] {
  if (!s.assemblyMarks) return [];
  const list = fasteners(s);
  const box = boxSize(s);
  const result: AssemblyMark[] = [];
  const specs = panelSpecs(s);

  specs.forEach((spec, index) => {
    const digit = (index + 1) as 1 | 2 | 3 | 4;
    const zLow = Math.max(FLOOR_T + 1.0, innerBottom(spec, s) + 1.2);
    const zHigh = s.baseHeight - 1.4;
    const availH = zHigh - zLow;
    if (availH < 4.5) return;
    const height = Math.min(7.6, Math.max(4.5, availH - 0.8));
    const width = height * DIGIT_ASPECT;
    const z = (zLow + zHigh) / 2;
    const pad = 2.2;

    if (spec.periodic) {
      const r = box.r;
      const circ = 2 * Math.PI * r;
      const blocked: [number, number][] = [];
      for (const f of list) {
        if (f.spec.side !== spec.side) continue;
        const c = f.along * r;
        if (f.kind === 'pin') {
          const h = PIN_R + s.clearance + pad;
          blocked.push([c - h, c + BAYONET_TRAVEL + h]);
        } else {
          const h = fastenerWidth(f.kind, s) / 2 + pad;
          blocked.push([c - h, c + h]);
        }
      }
      if (s.cableNotch) {
        const exitAngle = s.wireExit === 'bottom' ? 1.5 * Math.PI : s.wireExit === 'right' ? 0 : Math.PI;
        const c = exitAngle * r;
        const h = s.cableWidth / 2 + s.clearance + pad;
        blocked.push([c - h, c + h]);
      }
      const isClear = (pos: number) => {
        const half = width / 2;
        for (const [a, b] of blocked) {
          for (const shift of [-circ, 0, circ]) {
            if (pos + half > a + shift && pos - half < b + shift) return false;
          }
        }
        return true;
      };
      // Prefer exact top (12 o'clock, angle π/2) and step outward symmetrically if occupied.
      const preferred = 0.5 * Math.PI * r;
      let chosen: number | null = null;
      for (let delta = 0; delta <= circ / 2; delta += 2) {
        for (const sign of delta === 0 ? [1] : [1, -1]) {
          const p = ((preferred + sign * delta) % circ + circ) % circ;
          if (isClear(p)) { chosen = p; break; }
        }
        if (chosen !== null) break;
      }
      if (chosen !== null) result.push({ digit: 1, spec, along: chosen / r, z, height, width });
      return;
    }

    const faceHalf = (spec.side === 'top' || spec.side === 'bottom' ? box.ax : box.ay) - 3.2;
    const blocked: [number, number][] = [];
    for (const f of list) {
      if (f.spec.side !== spec.side) continue;
      const h = fastenerWidth(f.kind, s) / 2 + pad;
      blocked.push([f.along - h, f.along + h]);
    }
    if (s.cableNotch && spec.side === s.wireExit) {
      const h = s.cableWidth / 2 + s.clearance + pad;
      blocked.push([-h, h]);
    }
    // Merge blocked spans and pick the free interval closest to the center that holds the digit.
    blocked.sort((a, b) => a[0] - b[0]);
    const free: [number, number][] = [];
    let cursor = -faceHalf;
    for (const [a, b] of blocked) {
      if (b <= cursor) continue;
      if (a > cursor) free.push([cursor, Math.min(a, faceHalf)]);
      cursor = Math.max(cursor, b);
      if (cursor >= faceHalf) break;
    }
    if (cursor < faceHalf) free.push([cursor, faceHalf]);

    const candidates = free
      .filter(([a, b]) => b - a >= width)
      .map(([a, b]) => {
        const minC = a + width / 2, maxC = b - width / 2;
        // Prefer center (0) if it sits inside this interval; otherwise pick the interval midpoint.
        const center = 0 >= minC && 0 <= maxC ? 0 : (minC + maxC) / 2;
        return { center, dist: Math.abs(center), span: b - a };
      })
      .sort((a, b) => a.dist - b.dist || b.span - a.span);

    if (candidates.length) {
      result.push({ digit, spec, along: candidates[0].center, z, height, width });
    }
  });

  return result;
}

/** How far fastener bosses protrude inward past the box's inner wall, mm. */
export function innerBossProtrusion(s: LampSettings): number {
  const joint = jointType(s);
  if (joint === 'screw') return +(5 - WALL_T).toFixed(2);
  if (joint === 'magnet') {
    const m = magnetSpec(s);
    return m.needsBoss ? +(m.bossDepth - WALL_T).toFixed(2) : 0;
  }
  if (joint === 'snap') {
    const pocket = s.snapDepth + 0.3;
    return WALL_T - pocket < 1.0 ? +(pocket + 1.0 - WALL_T).toFixed(2) : 0;
  }
  return 0;
}

/** Approximate bending strain, not a load or printability rating. */
export function snapStrain(s: LampSettings): number {
  return Math.max(...panelSpecs(s).map(spec => {
    const p = snapProfile(spec, s);
    const length = Math.max(4, p.root - p.tooth);
    return (150 * p.beam * (s.snapDepth + 0.12)) / (length * length);
  }));
}

export interface BatterySpec {
  d: number;
  length: number;
  count: number;
  label: string;
  trayW: number;
  trayL: number;
  trayH: number;
  /** Tray centre, mm from the box axis (towards the cable side). */
  offsetY: number;
  ok: boolean;
  message: string;
}

const CELLS: Record<Exclude<BatteryType, 'none'>, { d: number; length: number; count: number; label: string }> = {
  aa2: { d: 14.5, length: 50.5, count: 2, label: '2 × AA' },
  aaa2: { d: 10.5, length: 44.5, count: 2, label: '2 × AAA' },
  aa3: { d: 14.5, length: 50.5, count: 3, label: '3 × AA' },
  '18650': { d: 18.4, length: 65, count: 1, label: '1 × 18650' },
};

/** Battery tray that fits the hollow base beside the LED stand, with fit checks. */
export function batterySpec(s: LampSettings): BatterySpec | null {
  if (s.batteryType === 'none') return null;
  const cell = CELLS[s.batteryType];
  const gap = 0.7, wall = 1.6;
  const trayW = cell.count * (cell.d + gap) + gap;
  const trayL = cell.length + 2 * wall + (s.batteryMount === 'screw' || s.batteryMount === 'clip' ? 8 : 0);
  const trayH = cell.d + 2 * wall;
  const box = boxSize(s);
  const innerHalfY = (s.shape === 'round' ? box.r : box.ay) - WALL_T;
  const innerHalfX = (s.shape === 'round' ? box.r : box.ax) - WALL_T;
  const stripMargin = s.lithophane && s.lithoLight === 'strip' ? 3.5 : 1.5;
  const offsetY = -(innerHalfY - trayL / 2 - stripMargin);
  const innerH = s.baseHeight - FLOOR_T - 2;
  const problems: string[] = [];
  const cornerX = trayW / 2, cornerY = Math.abs(offsetY) + trayL / 2;
  if (s.shape === 'round' ? Math.hypot(cornerX, cornerY) > innerHalfX - stripMargin : trayW > 2 * (innerHalfX - stripMargin)) problems.push('по ширине');
  if (trayL > 2 * (innerHalfY - stripMargin)) problems.push('по длине');
  if (trayH > innerH) problems.push('по высоте');
  return {
    ...cell, trayW, trayL, trayH, offsetY, ok: problems.length === 0,
    message: problems.length
      ? `Отсек ${cell.label} не помещается внутри корпуса ${problems.join(', ')}. Увеличьте размеры корпуса или высоту.`
      : `Отсек ${cell.label}: ${trayW.toFixed(0)} × ${trayL.toFixed(0)} × ${trayH.toFixed(0)} мм.`,
  };
}
