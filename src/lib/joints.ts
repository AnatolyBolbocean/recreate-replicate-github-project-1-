import * as THREE from 'three';
import { concat, subtract, transformed } from './csg';
import { boxFrame, panelFrame } from './frames';
import {
  BAYONET_TRAVEL, DIGIT_ASPECT, DIGIT_POLYGONS, FLOOR_T, PIN_R, SCREW_HEAD, SCREW_HOLE, SNAP, WALL_T,
  assemblyMarks, cableNotchHeight, cornerJointBand, fasteners, innerBottom, magnetSpec, panelFlipped, panelSpecs, safeMarkDepth,
  snapJawHeight, snapProfile, type Fastener, type LampSettings, type Side,
} from './lampTypes';

export interface CornerPart {
  id: string;
  name: string;
  file: string;
  note: string;
  geometry: THREE.BufferGeometry;
}

/** Corner clip or M2 L-bracket (print 4 copies) for joining rectangular wall panels to each other. */
export function buildCornerParts(s: LampSettings): CornerPart[] {
  if (s.shape !== 'rect' || (s.wallCornerJoint !== 'clip' && s.wallCornerJoint !== 'screw')) return [];
  const t = s.thickness;
  const c = s.clearance;
  const h = Math.max(10, Math.min(s.cornerJointHeight, s.panelHeight - s.baseHeight - 1 > 10 ? s.cornerJointHeight : 14));
  if (s.wallCornerJoint === 'clip') {
    const outerW = 1.8;
    const arm = 7.5;
    const gap = t + c;
    // L-shaped channel sleeve hugging the exterior corner of two meeting walls of thickness `t`.
    const shape = new THREE.Shape();
    const ox = arm, oy = arm;
    shape.moveTo(outerW, outerW);
    shape.lineTo(-ox, outerW);
    shape.lineTo(-ox, -(gap + outerW));
    shape.lineTo(-ox + 1.4, -(gap + outerW));
    shape.lineTo(-ox + 1.4, -gap);
    shape.lineTo(-gap, -gap);
    shape.lineTo(-gap, -oy + 1.4);
    shape.lineTo(-(gap + outerW), -oy + 1.4);
    shape.lineTo(-(gap + outerW), -oy);
    shape.lineTo(outerW, -oy);
    shape.closePath();
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
    geometry.computeVertexNormals();
    return [{
      id: 'corner-clip',
      name: 'Угловая клипса (×4 шт.)',
      file: '11-uglovaya-klipsa.stl',
      note: `Напечатайте 4 шт. вертикально. Надевается на стык двух соседних стенок (толщина ${t.toFixed(1)} мм, зазор ${c.toFixed(2)} мм, высота ${h.toFixed(0)} мм).`,
      geometry,
    }];
  }

  // M2 internal L-bracket sitting just inside the corner.
  const arm = 9.0;
  const wt = 2.6;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(-arm, 0);
  shape.lineTo(-arm, -wt);
  shape.lineTo(-wt, -wt);
  shape.lineTo(-wt, -arm);
  shape.lineTo(0, -arm);
  shape.closePath();
  let bracket: THREE.BufferGeometry = new THREE.ExtrudeGeometry(shape, { depth: h, bevelEnabled: false });
  const zPositions = [h * 0.28, h * 0.72];
  const cutters: THREE.BufferGeometry[] = [];
  for (const hz of zPositions) {
    // Wing along -X: hole axis along Y.
    const hx = new THREE.CylinderGeometry(0.85, 0.85, wt + 2.4, 20);
    hx.translate(-(wt + 3.2), -wt / 2, hz);
    cutters.push(hx);
    // Wing along -Y: hole axis along X.
    const hy = new THREE.CylinderGeometry(0.85, 0.85, wt + 2.4, 20);
    hy.rotateZ(Math.PI / 2);
    hy.translate(-wt / 2, -(wt + 3.2), hz);
    cutters.push(hy);
  }
  const combined = concat(cutters);
  const result = subtract(bracket, combined);
  bracket.dispose(); combined.dispose(); cutters.forEach(g => g.dispose());
  result.computeVertexNormals();
  return [{
    id: 'corner-bracket',
    name: 'Угловой уголок M2 (×4 шт.)',
    file: '11-uglovoy-ugolok.stl',
    note: `Напечатайте 4 шт. вертикально. Крепится изнутри каждого угла на саморезы M2×6 (по 4 шт. на уголок).`,
    geometry: result,
  }];
}

/** Material to add to a part, and straight cutters to subtract from it (in that part's frame). */
export interface PartOps {
  add: THREE.BufferGeometry[];
  cut: THREE.BufferGeometry[];
}

export interface JointOps {
  box: PartOps;
  panels: Map<Side, PartOps>;
}

type Profile = [number, number][];

/** Axis-aligned block in feature coordinates (x along the surface, y height, z = ρ). */
function block(x0: number, x1: number, y0: number, y1: number, r0: number, r1: number): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(x1 - x0, y1 - y0, r1 - r0);
  geometry.translate((x0 + x1) / 2, (y0 + y1) / 2, (r0 + r1) / 2);
  return geometry;
}

/** Cylinder whose axis runs along ρ. */
function rhoCylinder(x: number, y: number, radius: number, r0: number, r1: number, segments = 40): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(radius, radius, r1 - r0, segments);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(x, y, (r0 + r1) / 2);
  return geometry;
}

function shapeOf(profile: Profile): THREE.Shape {
  const shape = new THREE.Shape();
  profile.forEach(([a, b], index) => (index ? shape.lineTo(a, b) : shape.moveTo(a, b)));
  shape.closePath();
  return shape;
}

/** Profile of (x, y) pairs extruded along ρ from r0 to r1. */
function prismAlongRho(profile: Profile, r0: number, r1: number): THREE.BufferGeometry {
  const geometry = new THREE.ExtrudeGeometry(shapeOf(profile), { depth: r1 - r0, bevelEnabled: false });
  geometry.translate(0, 0, r0);
  return geometry;
}

/** Single-polygon recessed digit cutter in feature coordinates, oriented for reading. */
function digitCutter(digit: 1 | 2 | 3 | 4, height: number, centerZ: number, flipX: boolean, r0: number, r1: number): THREE.BufferGeometry {
  const raw = DIGIT_POLYGONS[digit].map(([px, py]): [number, number] => [
    (px - DIGIT_ASPECT / 2) * height * (flipX ? -1 : 1),
    centerZ + (py - 0.5) * height,
  ]);
  const profile = flipX ? raw.reverse() : raw;
  return prismAlongRho(profile, r0, r1);
}

/** Stepped hole (through-hole plus counterbore) as one lathe solid along ρ. */
function steppedHole(y: number, holeR: number, headR: number, r0: number, rStep: number, r1: number): THREE.BufferGeometry {
  const profile = [[0, r0], [holeR, r0], [holeR, rStep], [headR, rStep], [headR, r1], [0, r1]].map(([radius, rho]) => new THREE.Vector2(radius, rho));
  const geometry = new THREE.LatheGeometry(profile, 32);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, y, 0);
  return geometry;
}

/** L-shaped groove: a vertical leg open at the bottom and a horizontal leg, one solid extruded along ρ. */
function lGroove(half: number, y0: number, yPin: number, travel: number, r0: number, r1: number): THREE.BufferGeometry {
  return prismAlongRho(
    [[-half, y0], [half, y0], [half, yPin - half], [travel + half, yPin - half], [travel + half, yPin + half], [-half, yPin + half]],
    r0,
    r1,
  );
}

/** Profile of (height, ρ) pairs extruded along x from x0 to x1. */
function prismAlongX(profile: Profile, width: number, centerX = 0): THREE.BufferGeometry {
  const geometry = new THREE.ExtrudeGeometry(shapeOf(profile), { depth: width, bevelEnabled: false });
  geometry.translate(0, 0, centerX - width / 2);
  // source (X, Y, Z) → feature (y, ρ, x)
  return transformed(geometry, new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)));
}

/** Profile of (x, ρ) pairs extruded along the height from y0 to y1. */
function prismAlongY(profile: Profile, y0: number, y1: number): THREE.BufferGeometry {
  const geometry = new THREE.ExtrudeGeometry(shapeOf(profile), { depth: y1 - y0, bevelEnabled: false });
  geometry.translate(0, 0, y0);
  // source (X, Y, Z) → feature (x, ρ, y)
  return transformed(geometry, new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0)));
}

function snapOpening(halfWidth: number, root: number, access: number, notch: number, outer: number): Profile {
  const slit = SNAP.slit;
  const arc = (x: number): Profile => Array.from({ length: 7 }, (_, i) => [
    x + Math.cos(i * Math.PI / 6) * slit / 2,
    root - slit / 2 + Math.sin(i * Math.PI / 6) * slit / 2,
  ]);
  const rect = outer > halfWidth + slit;
  return [
    [-outer, -6], [outer, -6],
    ...(rect ? [[outer, notch], [halfWidth + slit, notch]] as Profile : []),
    ...arc(halfWidth + slit / 2), [halfWidth, access], [-halfWidth, access],
    ...arc(-halfWidth - slit / 2),
    ...(rect ? [[-halfWidth - slit, notch], [-outer, notch]] as Profile : []),
  ];
}

/** Everything that holds the walls to the box, plus the cable notch. All cuts are straight. */
export function jointOps(s: LampSettings): JointOps {
  const ops: JointOps = { box: { add: [], cut: [] }, panels: new Map() };
  for (const spec of panelSpecs(s)) ops.panels.set(spec.side, { add: [], cut: [] });

  const c = s.clearance, t = s.thickness;
  const toBox = (geometry: THREE.BufferGeometry, f: Fastener) => transformed(geometry, boxFrame(f.spec, f.along, s));
  const toPanel = (geometry: THREE.BufferGeometry, f: Fastener) => transformed(geometry, panelFrame(f.spec, f.along, s));
  const addBox = (g: THREE.BufferGeometry, f: Fastener) => ops.box.add.push(toBox(g, f));
  const cutBox = (g: THREE.BufferGeometry, f: Fastener) => ops.box.cut.push(toBox(g, f));
  const addPanel = (g: THREE.BufferGeometry, f: Fastener) => ops.panels.get(f.spec.side)!.add.push(toPanel(g, f));
  const cutPanel = (g: THREE.BufferGeometry, f: Fastener) => ops.panels.get(f.spec.side)!.cut.push(toPanel(g, f));

  for (const f of fasteners(s)) {
    const bottom = innerBottom(f.spec, s);
    switch (f.kind) {
      case 'snap': {
        const { tongue, slit, hook, jawInner, jawWidth, jawBaseH, jawThick } = SNAP;
        const p = snapProfile(f.spec, s);
        const depth = s.snapDepth;
        const halfT = tongue / 2;
        const embed = c + Math.min(0.58, t * 0.46);

        // The upper ramp cams the tongue out on removal; the lower one guides insertion.
        addPanel(prismAlongX([
          [p.entry, embed], [p.entry, c], [p.tooth, -depth], [p.lock - p.cam, -depth], [p.lock, c], [p.lock, embed],
        ], hook), f);

        if (!f.spec.periodic) {
          const jawH = snapJawHeight(s);
          const jawInnerRho = c + t + p.play;
          const jawProfile: Profile = [
            [0.02, -0.8],
            [0.02, jawInnerRho + jawThick],
            [jawH, jawInnerRho + jawThick],
            [jawH, jawInnerRho + 0.8],
            [jawH - 1.4, jawInnerRho],
            [jawBaseH, jawInnerRho],
            [jawBaseH, -0.8],
          ];
          const center = jawInner + jawWidth / 2;
          addBox(prismAlongX(jawProfile, jawWidth, center), f);
          addBox(prismAlongX(jawProfile, jawWidth, -center), f);

        }
        // One continuous U cut leaves room to slip a plastic shim under the tongue.
        const outer = f.spec.periodic ? halfT + slit : jawInner + jawWidth + p.play;
        cutPanel(prismAlongRho(snapOpening(halfT, p.root, p.access, p.notchTop, outer), c - 2.2, c + t + 1.2), f);

        if (t - p.beam > 0.2) {
          const start = p.lock + 0.55;
          const end = p.root + 1.45;
          const recessedRho = c + t - p.beam;
          // Taper the relief to preserve the flexibility even with a thicker shade.
          cutPanel(prismAlongX([
            [start, c - 1.8], [start, c - 0.3], [start + 1.2, recessedRho],
            [end - 1.25, recessedRho], [end, c - 0.3], [end, c - 1.8],
          ], tongue - 0.24), f);
        }

        // Locking pocket in the box outer wall; add a thin interior pad only if the hook is deep.
        const pocketDepth = depth + 0.3;
        if (WALL_T - pocketDepth < 1.0) {
          const padBottom = Math.max(FLOOR_T - 0.3, p.entry - 1.1);
          addBox(block(-hook / 2 - 1.3, hook / 2 + 1.3, padBottom, p.lock + 1.1, -(pocketDepth + 1.0), -1.0), f);
        }
        cutBox(block(-hook / 2 - p.play, hook / 2 + p.play, p.entry - 0.3, p.lock + 0.2 + p.play * 0.65, -pocketDepth, 1.5), f);

        // Lead-in chamfer at the top edge of the box wall above the tongue for effortless insertion.
        const chamferStart = s.baseHeight - 1.6;
        if (chamferStart > p.lock + p.play + 0.8) {
          cutBox(prismAlongX([
            [chamferStart, 0], [s.baseHeight + 0.6, -1.0], [s.baseHeight + 0.6, 1.2], [chamferStart, 1.2],
          ], hook + 2 * p.play), f);
        }
        break;
      }
      case 'dovetail': {
        // Sliding dovetail: a rail on the wall slides down into a groove that is open at the top of the box.
        const depth = 1.2, top = s.baseHeight - 0.8;
        addPanel(prismAlongY([[-1.5, c + 0.5], [1.5, c + 0.5], [1.5, c], [2.6, -depth], [-2.6, -depth], [-1.5, c]], bottom + 0.4, top), f);
        cutBox(prismAlongY([[-1.5 - c, 1.5], [1.5 + c, 1.5], [1.5 + c, 0], [2.6 + c, -depth - 0.15], [-2.6 - c, -depth - 0.15], [-1.5 - c, 0]], 2.6, s.baseHeight + 2), f);
        break;
      }
      case 'screw': {
        // M2 self-tapping screw through a counterbored hole into a boss behind the box wall.
        const counterbore = Math.min(1, t - 0.8);
        if (counterbore > 0.2) cutPanel(steppedHole(f.z, SCREW_HOLE / 2, SCREW_HEAD / 2, c - 1.2, c + t - counterbore, c + t + 1.2), f);
        else cutPanel(rhoCylinder(0, f.z, SCREW_HOLE / 2, c - 1.2, c + t + 1.2, 24), f);
        addBox(rhoCylinder(0, f.z, 3.5, -5, -1, 32), f);
        cutBox(rhoCylinder(0, f.z, 0.85, -4.2, 0.8, 20), f);
        break;
      }
      case 'magnet': {
        // Opposing blind pockets: one in the box wall and one in the panel inner face, aligned on the same axis.
        const m = magnetSpec(s);
        const startOffset = f.spec.periodic ? 1.4 : 0.8;
        cutPanel(rhoCylinder(0, f.z, m.pocketD / 2, c - startOffset, c + m.pocketDepth, 36), f);
        if (m.needsBoss) addBox(rhoCylinder(0, f.z, m.bossR, -m.bossDepth, -1, 36), f);
        cutBox(rhoCylinder(0, f.z, m.pocketD / 2, -m.pocketDepth, startOffset, 36), f);
        break;
      }
      case 'pin': {
        // Bayonet: a pin on the box runs in an L-shaped groove cut into the inner face of the tube.
        const reach = s.snapDepth;
        addBox(rhoCylinder(0, f.z, PIN_R, -0.8, c + reach, 24), f);
        const half = PIN_R + c;
        cutPanel(lGroove(half, -6, f.z, BAYONET_TRAVEL, c - 1.2, c + reach + 0.3), f);
        break;
      }
    }
  }

  if (s.cableNotch) {
    const specs = panelSpecs(s);
    const spec = s.shape === 'round' ? specs[0] : specs.find(candidate => candidate.side === s.wireExit)!;
    const along = s.shape === 'round' ? (s.wireExit === 'bottom' ? 1.5 * Math.PI : s.wireExit === 'right' ? 0 : Math.PI) : 0;
    const f: Fastener = { kind: 'snap', spec, along, z: 0 };
    const half = s.cableWidth / 2 + c;
    const height = cableNotchHeight(s);
    cutBox(block(-half, half, -1, height, -(WALL_T + 1.8), 1.2), f);
    cutPanel(block(-half, half, -6, height + c, c - 1.2, c + t + 1.2), f);
  }

  if (s.assemblyMarks) {
    const boxDepth = safeMarkDepth(s, 'box');
    const panelDepth = safeMarkDepth(s, 'panel');
    for (const mark of assemblyMarks(s)) {
      const f: Fastener = { kind: 'snap', spec: mark.spec, along: mark.along, z: mark.z };
      const bFrame = boxFrame(mark.spec, mark.along, s);
      const boxFlip = bFrame.determinant() < 0;
      const sag = mark.spec.periodic ? mark.spec.radius - Math.sqrt(Math.max(1, mark.spec.radius ** 2 - (mark.width / 2) ** 2)) : 0;
      // Shallow recessed digit on the outer wall of the box.
      ops.box.cut.push(transformed(digitCutter(mark.digit, mark.height, mark.z, boxFlip, -(boxDepth + sag), 1.0), bFrame));

      // Matching shallow recessed digit on the wall's solid base band (inner or outer face).
      const onOuter = s.assemblyMarkSide === 'outer';
      // Bottom/right panel print frames are mirrored so the exported STL is not mirrored;
      // compensate so the digit reads correctly on the physical panel face.
      const panelFrameFlips = !mark.spec.periodic && panelFlipped(mark.spec.side);
      const panelFlip = mark.spec.periodic ? !onOuter : (onOuter !== panelFrameFlips);
      const r0 = onOuter ? c + t - panelDepth - sag : c - 1.0;
      const r1 = onOuter ? c + t + 1.0 : c + panelDepth;
      cutPanel(digitCutter(mark.digit, mark.height, mark.z, panelFlip, r0, r1), f);
    }
  }

  // Wall-to-wall corner joints (rectangular lamps only), applied directly in panel print frame.
  if (s.shape === 'rect' && (s.wallCornerJoint === 'finger' || s.wallCornerJoint === 'dovetail' || s.wallCornerJoint === 'screw')) {
    const band = cornerJointBand(s);
    for (const spec of panelSpecs(s)) {
      const target = ops.panels.get(spec.side)!;
      const half = spec.width / 2;
      if (s.wallCornerJoint === 'screw') {
        const bracketH = Math.max(10, Math.min(s.cornerJointHeight, s.panelHeight - s.baseHeight - 1 > 10 ? s.cornerJointHeight : 14));
        const zStart = Math.max(s.baseHeight + 1.0, s.panelHeight - bracketH);
        const zA = zStart + bracketH * 0.28;
        const zB = zStart + bracketH * 0.72;
        const edgeInset = t + 3.2 + 2.6;
        for (const sign of [-1, 1]) {
          for (const hz of [zA, zB]) {
            target.cut.push(rhoCylinder(sign * (half - edgeInset), hz, SCREW_HOLE / 2, -1.2, t + 1.2, 20));
          }
        }
      } else {
        const taper = s.wallCornerJoint === 'dovetail' ? 0.3 : 0;
        for (let i = 0; i < band.bands; i++) {
          const y0 = band.z0 + i * band.bandH;
          const y1 = y0 + band.bandH;
          // Positive end (+half) holds tabs on even bands; negative end (-half) holds tabs on odd bands.
          if (i % 2 === 0) {
            // +half: add protruding tab up to exact corner outer edge.
            const tab = prismAlongRho([
              [half - t - 0.3, y0 - taper],
              [half, y0],
              [half, y1],
              [half - t - 0.3, y1 + taper],
            ], 0, t);
            target.add.push(tab);
            // -half: cut mating slot with clearance.
            const notch = prismAlongRho([
              [-half - 1.2, y0 - c * 0.5],
              [-half + t + c, y0 - taper - c * 0.5],
              [-half + t + c, y1 + taper + c * 0.5],
              [-half - 1.2, y1 + c * 0.5],
            ], -1.2, t + 1.2);
            target.cut.push(notch);
          } else {
            // +half: cut mating slot with clearance.
            const notch = prismAlongRho([
              [half - t - c, y0 - taper - c * 0.5],
              [half + 1.2, y0 - c * 0.5],
              [half + 1.2, y1 + c * 0.5],
              [half - t - c, y1 + taper + c * 0.5],
            ], -1.2, t + 1.2);
            target.cut.push(notch);
            // -half: add protruding tab up to exact corner outer edge.
            const tab = prismAlongRho([
              [-half, y0],
              [-half + t + 0.3, y0 - taper],
              [-half + t + 0.3, y1 + taper],
              [-half, y1],
            ], 0, t);
            target.add.push(tab);
          }
        }
      }
    }
  }
  return ops;
}
