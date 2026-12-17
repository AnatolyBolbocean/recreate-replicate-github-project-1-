import * as THREE from 'three';
import { boxSize, panelFlipped, type LampSettings, type PanelSpec, type Side } from './lampTypes';

/**
 * Coordinate systems
 * ------------------
 * World: z is the distance from the wall, the lamp axis is the z axis.
 * Panel (print) frame, rectangular: x = along the face, y = world height, z = depth
 *   (0 on the outer face, thickness on the inner face). The round tube uses world coordinates.
 *   Bottom/right panels mirror x so the exported flat piece matches the outside view.
 * Feature frame: x = along the surface, y = world height, z = ρ — the distance outward from
 *   the box surface. The box surface is ρ = 0, the inner face of a panel is ρ = clearance and
 *   the outer face of a panel is ρ = clearance + thickness.
 */

/** Panel print frame → world. */
export function panelMatrix(side: Side, width: number, length: number): THREE.Matrix4 {
  switch (side) {
    case 'top': return new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, -1, length / 2, 0, 1, 0, 0, 0, 0, 0, 1);
    case 'bottom': return new THREE.Matrix4().set(-1, 0, 0, 0, 0, 0, 1, -length / 2, 0, 1, 0, 0, 0, 0, 0, 1);
    case 'right': return new THREE.Matrix4().set(0, 0, -1, width / 2, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1);
    case 'left': return new THREE.Matrix4().set(0, 0, 1, -width / 2, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1);
    default: return new THREE.Matrix4();
  }
}

/** Feature frame → world, anchored on the box surface. */
export function boxFrame(spec: PanelSpec, along: number, s: LampSettings): THREE.Matrix4 {
  const box = boxSize(s);
  const up = new THREE.Vector3(0, 0, 1);
  let normal: THREE.Vector3, tangent: THREE.Vector3, origin: THREE.Vector3;
  switch (spec.side) {
    case 'top': normal = new THREE.Vector3(0, 1, 0); tangent = new THREE.Vector3(1, 0, 0); origin = new THREE.Vector3(along, box.ay, 0); break;
    case 'bottom': normal = new THREE.Vector3(0, -1, 0); tangent = new THREE.Vector3(1, 0, 0); origin = new THREE.Vector3(along, -box.ay, 0); break;
    case 'right': normal = new THREE.Vector3(1, 0, 0); tangent = new THREE.Vector3(0, 1, 0); origin = new THREE.Vector3(box.ax, along, 0); break;
    case 'left': normal = new THREE.Vector3(-1, 0, 0); tangent = new THREE.Vector3(0, 1, 0); origin = new THREE.Vector3(-box.ax, along, 0); break;
    default:
      normal = new THREE.Vector3(Math.cos(along), Math.sin(along), 0);
      tangent = new THREE.Vector3(-Math.sin(along), Math.cos(along), 0);
      origin = normal.clone().multiplyScalar(box.r);
  }
  return new THREE.Matrix4().makeBasis(tangent, up, normal).setPosition(origin);
}

/** Feature frame → panel print frame. */
export function panelFrame(spec: PanelSpec, along: number, s: LampSettings): THREE.Matrix4 {
  if (spec.periodic) return boxFrame(spec, along, s);
  const flipped = panelFlipped(spec.side);
  return new THREE.Matrix4()
    .makeBasis(new THREE.Vector3(flipped ? -1 : 1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1))
    .setPosition(flipped ? -along : along, 0, s.clearance + s.thickness);
}
