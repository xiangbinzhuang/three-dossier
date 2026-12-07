import * as THREE from 'three';
import { MODEL, sample, simulate } from './physics.js';

export const BASE_TOP = 0.18;
export const PIVOT_HEIGHT = 2.58;
export const SUPPORT_RADIUS = 0.038;
export const SUPPORT_FOOT = new THREE.Vector3(-0.52, BASE_TOP, -0.62);
const TRAIL_SECONDS = 16;
const FRAMES = MODEL.duration * MODEL.sampleRate;

export function createRig() {
  const root = new THREE.Group();
  root.name = 'foucault-pendulum';
  const mat = {
    base: new THREE.MeshStandardMaterial({ color: 0x1d252c, metalness: 0.72, roughness: 0.33 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x9b8059, metalness: 0.9, roughness: 0.29 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xa8b5bf, metalness: 0.92, roughness: 0.24 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xd4a866, metalness: 0.94, roughness: 0.22 }),
    wire: new THREE.MeshStandardMaterial({ color: 0xc3cbd0, metalness: 0.84, roughness: 0.3 }),
    marks: new THREE.LineBasicMaterial({ color: 0xc1cbd2, transparent: true, opacity: 0.65 }),
  };

  function mesh(geometry, material, x, y, z, parent = root) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    object.castShadow = true;
    parent.add(object);
    return object;
  }

  function cylinder(radius, height, material, x, y, z, parent = root) {
    return mesh(new THREE.CylinderGeometry(radius, radius, height, 64),
      material, x, y, z, parent);
  }

  cylinder(1.0, 0.12, mat.base, 0, 0.06, 0);
  cylinder(0.985, 0.025, mat.trim, 0, 0.1325, 0);
  cylinder(0.97, 0.035, mat.base, 0, 0.1625, 0);
  const dialY = BASE_TOP + 0.006;
  for (const radius of [0.48, 0.75]) {
    const points = Array.from({ length: 128 }, (_, i) => {
      const a = 2 * Math.PI * i / 128;
      return new THREE.Vector3(radius * Math.sin(a), dialY, -radius * Math.cos(a));
    });
    root.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(points), mat.marks));
  }
  const ticks = [];
  for (let i = 0; i < 72; i++) {
    const a = 2 * Math.PI * i / 72;
    const inner = i % 6 === 0 ? 0.65 : i % 3 === 0 ? 0.69 : 0.72;
    for (const radius of [inner, 0.75]) ticks.push(
      new THREE.Vector3(radius * Math.sin(a), dialY, -radius * Math.cos(a)));
  }
  const letters = {
    N: [[-.025, -.035], [-.025, .035], [-.025, .035], [.025, -.035], [.025, -.035], [.025, .035]],
    E: [[-.025, -.035], [-.025, .035], [-.025, .035], [.025, .035], [-.025, 0], [.018, 0], [-.025, -.035], [.025, -.035]],
    S: [[.025, .035], [-.025, .035], [-.025, .035], [-.025, 0], [-.025, 0], [.025, 0], [.025, 0], [.025, -.035], [.025, -.035], [-.025, -.035]],
    W: [[-.03, .035], [-.02, -.035], [-.02, -.035], [0, .01], [0, .01], [.02, -.035], [.02, -.035], [.03, .035]],
  };
  for (const [letter, x, z] of [['N', 0, -.84], ['E', .84, 0], ['S', 0, .84], ['W', -.84, 0]]) {
    for (const [dx, dz] of letters[letter]) ticks.push(new THREE.Vector3(x + dx, dialY, z - dz));
  }
  const markings = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ticks), mat.marks);
  markings.name = 'compass-markings';
  root.add(markings);

  cylinder(0.092, 0.045, mat.trim, SUPPORT_FOOT.x, BASE_TOP + 0.0225, SUPPORT_FOOT.z);
  const point = (x, y, z) => new THREE.Vector3(x, y, z);
  const supportPath = new THREE.CurvePath();
  supportPath.add(new THREE.LineCurve3(
    point(-0.52, BASE_TOP + 0.035, -0.62), point(-0.52, 2.43, -0.62)));
  supportPath.add(new THREE.QuadraticBezierCurve3(
    point(-0.52, 2.43, -0.62), point(-0.52, 2.80, -0.62), point(-0.26, 2.80, -0.31)));
  supportPath.add(new THREE.QuadraticBezierCurve3(
    point(-0.26, 2.80, -0.31), point(0, 2.80, 0), point(0, PIVOT_HEIGHT + 0.055, 0)));
  const support = mesh(new THREE.TubeGeometry(supportPath, 192, SUPPORT_RADIUS, 12, false),
    mat.steel, 0, 0, 0);
  support.name = 'rear-suspension';
  cylinder(0.028, 0.09, mat.trim, 0, PIVOT_HEIGHT + 0.025, 0);
  const pivot = new THREE.Object3D();
  pivot.position.set(0, PIVOT_HEIGHT, 0);
  root.add(pivot);

  const bob = new THREE.Group();
  bob.name = 'pendulum-bob';
  root.add(bob);
  const ball = mesh(new THREE.SphereGeometry(MODEL.radius, 48, 32), mat.brass, 0, 0, 0, bob);
  cylinder(0.019, 0.03, mat.trim, 0, MODEL.radius, 0, bob);
  const tip = mesh(new THREE.ConeGeometry(0.012, 0.04, 16), mat.brass,
    0, -MODEL.radius - 0.02, 0, bob);
  tip.rotation.z = Math.PI;
  const wire = mesh(new THREE.CylinderGeometry(0.004, 0.004, 1, 12), mat.wire, 0, 0, 0);
  wire.name = 'single-suspension-wire';

  function guide(color, dashed) {
    const geometry = new THREE.BufferGeometry().setFromPoints([
      point(0, dialY + 0.003, -0.58), point(0, dialY + 0.003, 0.58),
    ]);
    const options = { color, transparent: true, opacity: 0.65, depthWrite: false };
    const material = dashed
      ? new THREE.LineDashedMaterial({ ...options, dashSize: 0.024, gapSize: 0.02 })
      : new THREE.LineBasicMaterial(options);
    const line = new THREE.Line(geometry, material);
    if (dashed) line.computeLineDistances();
    line.userData.framingIgnore = true;
    root.add(line);
    return line;
  }
  const reference = guide(0x6c9eae, true);
  reference.name = 'initial-north-south-plane';
  const plane = guide(0xd6a15e, false);
  plane.position.y = 0.002;
  plane.name = 'precessing-plane';

  const trailGeometry = new THREE.BufferGeometry();
  trailGeometry.setAttribute('position', new THREE.BufferAttribute(
    new Float32Array((FRAMES + 1) * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const times = new Float32Array(FRAMES + 1);
  for (let i = 0; i <= FRAMES; i++) times[i] = i / MODEL.sampleRate;
  trailGeometry.setAttribute('sampleTime', new THREE.BufferAttribute(times, 1));
  const trail = new THREE.Line(trailGeometry, new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(0x71d9e8) }, time: { value: 0 } },
    vertexShader: `
      attribute float sampleTime;
      varying float vTime;
      void main() {
        vTime = sampleTime;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 color;
      uniform float time;
      varying float vTime;
      void main() {
        float age = time - vTime;
        if (age < 0.0 || age > ${TRAIL_SECONDS.toFixed(1)}) discard;
        float opacity = 0.8 * pow(1.0 - age / ${TRAIL_SECONDS.toFixed(1)}, 1.3);
        gl_FragColor = vec4(color, opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
  }));
  trail.name = 'projected-bob-trail';
  trail.frustumCulled = false;
  trail.userData.framingIgnore = true;
  root.add(trail);

  function setTrajectory(experiment) {
    const position = trailGeometry.getAttribute('position');
    const state = {};
    for (let i = 0; i <= FRAMES; i++) {
      sample(experiment, i / MODEL.sampleRate, state);
      position.setXYZ(i, state.east, dialY + 0.005, -state.north);
    }
    position.needsUpdate = true;
  }

  const up = new THREE.Vector3(0, 1, 0);
  const direction = new THREE.Vector3();
  const end = new THREE.Vector3();
  function setFrame(state, time) {
    const horizontal = state.east * state.east + state.north * state.north;
    bob.position.set(state.east, PIVOT_HEIGHT - Math.sqrt(MODEL.length ** 2 - horizontal), -state.north);
    direction.subVectors(pivot.position, bob.position).normalize();
    bob.quaternion.setFromUnitVectors(up, direction);
    end.copy(bob.position).addScaledVector(direction, MODEL.radius);
    direction.subVectors(end, pivot.position);
    wire.scale.y = direction.length();
    wire.position.copy(pivot.position).add(end).multiplyScalar(0.5);
    wire.quaternion.setFromUnitVectors(up, direction.normalize());
    plane.rotation.y = -state.bearing;
    const start = Math.max(0, Math.ceil((time - TRAIL_SECONDS) * MODEL.sampleRate));
    const finish = Math.min(FRAMES, Math.floor(time * MODEL.sampleRate));
    trail.geometry.setDrawRange(start, finish - start + 1);
    trail.material.uniforms.time.value = time;
  }
  const initial = simulate();
  setTrajectory(initial);
  setFrame(sample(initial, 0), 0);

  const safety = [];
  for (let i = 0; i < 64; i++) {
    const a = 2 * Math.PI * i / 64;
    safety.push(MODEL.amplitude * Math.sin(a), PIVOT_HEIGHT - MODEL.length,
      MODEL.amplitude * Math.cos(a));
  }
  const dialAnchor = new THREE.Object3D();
  dialAnchor.position.set(0.75, BASE_TOP, 0);
  root.add(dialAnchor);
  const footAnchor = new THREE.Object3D();
  footAnchor.position.copy(SUPPORT_FOOT);
  root.add(footAnchor);
  return {
    root,
    bounds: { top: 2.80 + SUPPORT_RADIUS, bottom: 0, halfW: 1.0 },
    framingSafety: { points: safety, radius: MODEL.radius + 0.065 },
    parts: [],
    joints: [pivot, ball, dialAnchor, footAnchor],
    mat,
    body: { bob, ball, tip, wire, pivot, support, plane, reference, trail, setFrame, setTrajectory },
  };
}
