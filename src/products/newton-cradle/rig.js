import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MODEL, positions } from './physics.js';

export const PIVOT_HEIGHT = 1.68;
export const BASE_TOP = 0.22;
export const RAIL_DEPTH = 0.24;
export const POST_X = 1.62;
export const POST_RADIUS = 0.035;

export function createRig() {
  const root = new THREE.Group();
  root.name = 'newton-cradle';

  const mat = {
    base: new THREE.MeshStandardMaterial({ color: 0x1b2025, metalness: 0.66, roughness: 0.34 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x927c5d, metalness: 0.86, roughness: 0.29 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xc3cbd1, metalness: 0.96, roughness: 0.19 }),
    frame: new THREE.MeshStandardMaterial({ color: 0x8e999f, metalness: 0.88, roughness: 0.27 }),
    wire: new THREE.MeshStandardMaterial({ color: 0xc5cbd0, metalness: 0.88, roughness: 0.28 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x30363c, metalness: 0.75, roughness: 0.36 }),
  };

  function mesh(geometry, material, x, y, z) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    object.castShadow = true;
    root.add(object);
    return object;
  }

  function box(width, height, depth, radius, material, x, y, z) {
    return mesh(new RoundedBoxGeometry(width, height, depth, 4, radius), material, x, y, z);
  }

  function cylinder(radius, length, material, x, y, z, axis = 'y') {
    const object = mesh(new THREE.CylinderGeometry(radius, radius, length, 24), material, x, y, z);
    if (axis === 'x') object.rotation.z = Math.PI / 2;
    if (axis === 'z') object.rotation.x = Math.PI / 2;
    return object;
  }

  box(3.60, 0.16, 1.04, 0.045, mat.base, 0, 0.08, 0);
  box(3.56, 0.035, 1.00, 0.025, mat.trim, 0, 0.1775, 0);
  box(3.50, 0.025, 0.94, 0.018, mat.base, 0, 0.2075, 0);
  box(0.52, 0.008, 0.12, 0.008, mat.dark, 0, BASE_TOP + 0.004, 0.35);

  const rearSupports = [];
  for (const x of [-POST_X, POST_X]) {
    const z = -RAIL_DEPTH;
    cylinder(0.075, 0.025, mat.dark, x, BASE_TOP + 0.0125, z);
    cylinder(0.056, 0.045, mat.trim, x, BASE_TOP + 0.0475, z);
    const support = cylinder(POST_RADIUS, PIVOT_HEIGHT - BASE_TOP - 0.07, mat.frame,
      x, (PIVOT_HEIGHT + BASE_TOP + 0.07) / 2, z);
    support.name = 'rear-support';
    rearSupports.push(support);
    cylinder(0.048, 0.045, mat.trim, x, PIVOT_HEIGHT - 0.01, z);
  }

  const bend = 0.11;
  const outerX = POST_X + bend;
  const point = (x, z) => new THREE.Vector3(x, PIVOT_HEIGHT, z);
  const framePath = new THREE.CurvePath();
  framePath.add(new THREE.LineCurve3(point(-POST_X, -RAIL_DEPTH), point(POST_X, -RAIL_DEPTH)));
  framePath.add(new THREE.QuadraticBezierCurve3(
    point(POST_X, -RAIL_DEPTH), point(outerX, -RAIL_DEPTH), point(outerX, -RAIL_DEPTH + bend)));
  framePath.add(new THREE.LineCurve3(point(outerX, -RAIL_DEPTH + bend), point(outerX, RAIL_DEPTH - bend)));
  framePath.add(new THREE.QuadraticBezierCurve3(
    point(outerX, RAIL_DEPTH - bend), point(outerX, RAIL_DEPTH), point(POST_X, RAIL_DEPTH)));
  framePath.add(new THREE.LineCurve3(point(POST_X, RAIL_DEPTH), point(-POST_X, RAIL_DEPTH)));
  framePath.add(new THREE.QuadraticBezierCurve3(
    point(-POST_X, RAIL_DEPTH), point(-outerX, RAIL_DEPTH), point(-outerX, RAIL_DEPTH - bend)));
  framePath.add(new THREE.LineCurve3(point(-outerX, RAIL_DEPTH - bend), point(-outerX, -RAIL_DEPTH + bend)));
  framePath.add(new THREE.QuadraticBezierCurve3(
    point(-outerX, -RAIL_DEPTH + bend), point(-outerX, -RAIL_DEPTH), point(-POST_X, -RAIL_DEPTH)));
  const frame = mesh(new THREE.TubeGeometry(framePath, 288, POST_RADIUS, 12, true),
    mat.frame, 0, 0, 0);
  frame.name = 'suspension-frame';

  const sphereGeometry = new THREE.SphereGeometry(MODEL.radius, 48, 32);
  const wireGeometry = new THREE.CylinderGeometry(0.006, 0.006, 1, 12);
  const up = new THREE.Vector3(0, 1, 0);
  const direction = new THREE.Vector3();
  const end = new THREE.Vector3();
  const balls = [];

  for (let i = 0; i < MODEL.count; i++) {
    const x = (i - (MODEL.count - 1) / 2) * MODEL.radius * 2;
    const ball = mesh(sphereGeometry, mat.steel, x, PIVOT_HEIGHT - MODEL.length, 0);
    ball.name = `ball-${i + 1}`;
    const anchors = [], wires = [];
    for (const z of [-RAIL_DEPTH, RAIL_DEPTH]) {
      cylinder(0.019, 0.028, mat.trim, x, PIVOT_HEIGHT - 0.015, z);
      const wire = mesh(wireGeometry, mat.wire, x, PIVOT_HEIGHT, z);
      wire.name = `ball-${i + 1}-wire`;
      anchors.push(new THREE.Vector3(x, PIVOT_HEIGHT, z));
      wires.push(wire);
    }
    balls.push({ ball, anchors, wires });
  }

  function setFrame(state) {
    const centres = positions(state);
    for (let i = 0; i < balls.length; i++) {
      const { ball, anchors, wires } = balls[i];
      ball.position.set(centres[i].x, PIVOT_HEIGHT + centres[i].y, 0);
      for (let j = 0; j < wires.length; j++) {
        const anchor = anchors[j];
        const wire = wires[j];
        direction.subVectors(anchor, ball.position).normalize();
        end.copy(ball.position).addScaledVector(direction, MODEL.radius);
        direction.subVectors(end, anchor);
        wire.scale.y = direction.length();
        wire.position.copy(anchor).add(end).multiplyScalar(0.5);
        wire.quaternion.setFromUnitVectors(up, direction.normalize());
      }
    }
  }

  const topAnchor = new THREE.Object3D();
  topAnchor.position.set(0, PIVOT_HEIGHT, RAIL_DEPTH);
  root.add(topAnchor);
  const baseAnchor = new THREE.Object3D();
  baseAnchor.position.set(POST_X, BASE_TOP, -RAIL_DEPTH);
  root.add(baseAnchor);

  return {
    root,
    bounds: { top: PIVOT_HEIGHT + 0.05, bottom: 0, halfW: Math.hypot(1.8, 0.52) },
    parts: [],
    joints: [topAnchor, balls[0].ball, balls[2].ball, baseAnchor],
    mat,
    body: { balls, rearSupports, frame, setFrame },
  };
}
