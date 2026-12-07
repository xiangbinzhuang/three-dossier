import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MODEL } from './physics.js';

export const PIVOT_HEIGHT = 2.14;
export const BASE_TOP = 0.22;
export const LOWER_RADIUS = 0.11;

const MAIN_DEPTH = 0.18;
const LINK_DEPTH = 0.22;
const GHOST_DEPTH = -0.72;
const TRAIL_SECONDS = 5;

export function createRig() {
  const root = new THREE.Group();
  root.name = 'double-pendulum';

  const mat = {
    base: new THREE.MeshStandardMaterial({ color: 0x1b2025, metalness: 0.68, roughness: 0.36 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x8c7046, metalness: 0.88, roughness: 0.3 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xaeb4b6, metalness: 0.9, roughness: 0.24 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xd5a45d, metalness: 0.88, roughness: 0.23 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x282c30, metalness: 0.8, roughness: 0.32 }),
    ghost: new THREE.MeshBasicMaterial({
      color: 0x70d7e8, transparent: true, opacity: 0.27, depthWrite: false,
    }),
  };

  function mesh(geometry, material, parent, x, y, z, castShadow = true) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    object.castShadow = castShadow;
    if (material === mat.ghost) object.userData.preserveAppearance = true;
    parent.add(object);
    return object;
  }

  function box(width, height, depth, radius, material, x, y, z) {
    return mesh(new RoundedBoxGeometry(width, height, depth, 4, radius), material, root, x, y, z);
  }

  function cylinder(radius, length, material, parent, x, y, z, alongZ = false, castShadow = true) {
    const object = mesh(new THREE.CylinderGeometry(radius, radius, length, 32), material,
      parent, x, y, z, castShadow);
    if (alongZ) object.rotation.x = Math.PI / 2;
    return object;
  }

  box(2.22, 0.16, 1.12, 0.035, mat.trim, -0.14, 0.08, -0.12);
  box(2.16, 0.06, 1.06, 0.022, mat.base, -0.14, 0.19, -0.12);
  box(0.48, 0.012, 0.12, 0.005, mat.dark, 0.53, 0.226, 0.20);
  for (const x of [-1.12, 0.84]) {
    for (const z of [-0.53, 0.29]) cylinder(0.018, 0.008, mat.steel, root, x, 0.225, z);
  }

  const postX = -0.97;
  const postZ = -0.39;
  const supportDepth = 0.16;
  cylinder(0.13, 0.055, mat.dark, root, postX, 0.248, postZ);
  cylinder(0.11, 0.06, mat.brass, root, postX, 0.305, postZ);
  cylinder(0.072, 0.045, mat.steel, root, postX, 0.357, postZ);
  cylinder(0.047, PIVOT_HEIGHT - 0.38, mat.steel, root,
    postX, (PIVOT_HEIGHT + 0.38) / 2, postZ);
  cylinder(0.068, 0.055, mat.brass, root, postX, PIVOT_HEIGHT - 0.005, postZ);
  const supportArm = box(1.08, 0.085, supportDepth, 0.025, mat.steel,
    -0.48, PIVOT_HEIGHT + 0.035, postZ);
  cylinder(0.053, 0.56, mat.steel, root, 0, PIVOT_HEIGHT, -0.11, true);
  cylinder(0.075, 0.075, mat.brass, root, 0, PIVOT_HEIGHT, MAIN_DEPTH, true);
  const pivotCap = cylinder(0.036, 0.085, mat.dark, root, 0, PIVOT_HEIGHT, MAIN_DEPTH + 0.045, true);

  function makePendulum(material, depth, ghost) {
    const linkDepth = ghost ? -LINK_DEPTH : LINK_DEPTH;
    const upper = new THREE.Group();
    upper.position.set(0, PIVOT_HEIGHT, depth);
    root.add(upper);
    const upperRod = cylinder(ghost ? 0.009 : 0.014, MODEL.length1, material, upper,
      0, -MODEL.length1 / 2, 0, false, !ghost);
    const first = mesh(new THREE.SphereGeometry(0.082, 32, 24), material, upper,
      0, -MODEL.length1, 0, !ghost);

    const lower = new THREE.Group();
    lower.position.set(0, -MODEL.length1, linkDepth);
    upper.add(lower);
    const lowerRod = cylinder(ghost ? 0.009 : 0.014, MODEL.length2, material, lower,
      0, -MODEL.length2 / 2, 0, false, !ghost);
    const second = mesh(new THREE.SphereGeometry(LOWER_RADIUS, 36, 28), material, lower,
      0, -MODEL.length2, 0, !ghost);
    // The shared pin connects two independently rotating, axially separated rods.
    cylinder(ghost ? 0.018 : 0.026, LINK_DEPTH, ghost ? material : mat.steel, upper,
      0, -MODEL.length1, linkDepth / 2, true, !ghost);
    if (!ghost) {
      cylinder(0.038, 0.045, mat.dark, upper, 0, -MODEL.length1, LINK_DEPTH + 0.02, true);
      cylinder(0.023, 0.05, mat.steel, upper, 0, -MODEL.length1, LINK_DEPTH + 0.05, true);
      cylinder(0.042, 0.04, mat.dark, lower, 0, -MODEL.length2, 0.102, true);
      cylinder(0.025, 0.045, mat.steel, lower, 0, -MODEL.length2, 0.123, true);
    }
    return { upper, lower, upperRod, lowerRod, first, second };
  }

  const primary = makePendulum(mat.brass, MAIN_DEPTH, false);
  const comparison = makePendulum(mat.ghost, GHOST_DEPTH, true);
  primary.upper.name = 'primary-pendulum';
  comparison.upper.name = 'comparison-pendulum';
  const guideGeometry = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, postZ - supportDepth / 2 + 0.01 - GHOST_DEPTH),
    new THREE.Vector3(0, 0, 0),
  ]);
  const pivotGuide = new THREE.Line(guideGeometry, new THREE.LineDashedMaterial({
    color: 0x70d7e8, transparent: true, opacity: 0.8, depthWrite: false,
    dashSize: 0.025, gapSize: 0.018,
  }));
  pivotGuide.name = 'comparison-pivot-guide';
  pivotGuide.computeLineDistances();
  comparison.upper.add(pivotGuide);

  function makeTrail(color, depth) {
    const geometry = new THREE.BufferGeometry();
    const frames = MODEL.duration * MODEL.sampleRate;
    const times = new Float32Array(frames + 1);
    for (let i = 0; i <= frames; i++) times[i] = i / MODEL.sampleRate;
    geometry.setAttribute('position', new THREE.BufferAttribute(
      new Float32Array((frames + 1) * 3), 3,
    ).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('sampleTime', new THREE.BufferAttribute(times, 1));
    const material = new THREE.ShaderMaterial({
      uniforms: {
        color: { value: new THREE.Color(color) },
        time: { value: 0 },
      },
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
          float opacity = 0.85 * pow(1.0 - age / ${TRAIL_SECONDS.toFixed(1)}, 1.3);
          gl_FragColor = vec4(color, opacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
    });
    const line = new THREE.Line(geometry, material);
    line.position.z = depth;
    line.frustumCulled = false;
    root.add(line);
    return line;
  }

  const primaryTrail = makeTrail(0xff9a3e, MAIN_DEPTH + LINK_DEPTH + 0.01);
  const comparisonTrail = makeTrail(0x71d9e8, GHOST_DEPTH - LINK_DEPTH + 0.01);
  primaryTrail.name = 'primary-trail';
  comparisonTrail.name = 'comparison-trail';
  const frames = MODEL.duration * MODEL.sampleRate;
  const framingSafety = {
    points: new Float32Array((frames + 1) * 2 * 2 * 3),
    radius: LOWER_RADIUS + 0.06,
  };

  function setPath(line, trajectory, depth, linkDepth, safetyOffset) {
    const position = line.geometry.attributes.position;
    const points = position.array;
    const safety = framingSafety.points;
    for (let i = 0; i <= frames; i++) {
      const a1 = trajectory[i * 4];
      const a2 = trajectory[i * 4 + 2];
      const x1 = MODEL.length1 * Math.sin(a1);
      const y1 = PIVOT_HEIGHT - MODEL.length1 * Math.cos(a1);
      const x2 = x1 + MODEL.length2 * Math.sin(a2);
      const y2 = y1 - MODEL.length2 * Math.cos(a2);
      points[i * 3] = x2;
      points[i * 3 + 1] = y2;
      const k = safetyOffset + i * 6;
      safety[k] = x1; safety[k + 1] = y1; safety[k + 2] = depth;
      safety[k + 3] = x2; safety[k + 4] = y2; safety[k + 5] = depth + linkDepth;
    }
    position.needsUpdate = true;
  }

  function setTrajectories(experiment) {
    setPath(primaryTrail, experiment.primary, MAIN_DEPTH, LINK_DEPTH, 0);
    setPath(comparisonTrail, experiment.comparison, GHOST_DEPTH, -LINK_DEPTH, (frames + 1) * 6);
  }

  function setFrame(a, b, time) {
    primary.upper.rotation.z = a[0];
    primary.lower.rotation.z = a[2] - a[0];
    comparison.upper.rotation.z = b[0];
    comparison.lower.rotation.z = b[2] - b[0];
    const start = Math.max(0, Math.floor((time - TRAIL_SECONDS) * MODEL.sampleRate));
    const end = Math.min(MODEL.duration * MODEL.sampleRate, Math.ceil(time * MODEL.sampleRate));
    for (const trail of [primaryTrail, comparisonTrail]) {
      trail.material.uniforms.time.value = time;
      trail.geometry.setDrawRange(start, end - start + 1);
    }
  }

  function setAction(action) {
    if (action !== 'compare' && action !== 'single') {
      throw new RangeError(`Unknown pendulum action: ${action}`);
    }
    comparison.upper.visible = action === 'compare';
    comparisonTrail.visible = action === 'compare';
    return action;
  }

  const pivot = new THREE.Object3D();
  pivot.position.set(0, PIVOT_HEIGHT, MAIN_DEPTH);
  root.add(pivot);
  const baseAnchor = new THREE.Object3D();
  baseAnchor.position.set(-0.97, BASE_TOP, postZ);
  root.add(baseAnchor);
  const reach = MODEL.length1 + MODEL.length2 + LOWER_RADIUS;

  return {
    root,
    bounds: {
      top: PIVOT_HEIGHT + reach,
      bottom: 0,
      halfW: Math.hypot(reach, Math.abs(GHOST_DEPTH - LINK_DEPTH) + LOWER_RADIUS),
    },
    parts: [],
    framingSafety,
    joints: [pivot, primary.first, primary.second, baseAnchor],
    mat,
    body: {
      primary, comparison, supportArm, pivotCap, pivotGuide, primaryTrail, comparisonTrail,
      setTrajectories, setFrame, setAction,
    },
  };
}
