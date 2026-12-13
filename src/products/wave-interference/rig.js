import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import {
  MODEL, createExperiment, nodePairCount, nodeZ, waveCoefficients, wavePeriod,
} from './physics.js';

export const WORLD_SCALE = 3.45;
export const FLOOR_SCALE = 1.95;
export const BASE_RADIUS = 1.70;
export const WATER_Y = 0.535;
export const BARRIER_X = MODEL.barrierX * WORLD_SCALE;
export const DISPLAY_AMPLITUDE = 0.025;
const TANK_LENGTH = MODEL.length * WORLD_SCALE;
const TANK_WIDTH = MODEL.width * WORLD_SCALE;
const WATER_LENGTH = TANK_LENGTH - 0.016, WATER_WIDTH = TANK_WIDTH - 0.016;
const WATER_BOTTOM = 0.338;
const WALL_BOTTOM = 0.285, WALL_TOP = 0.705;
const BARRIER_HEIGHT = WALL_TOP - WALL_BOTTOM;
const GRID_X = 256, GRID_Z = 120;
const BED_GRID_X = GRID_X / 2, BED_GRID_Z = GRID_Z / 2;
const SIDE_DEPTH_SEGMENTS = 6;
const WATER_EDGE_RADIUS = 0.05;
const NODE_SAMPLES = 120;

function refractedLight(hxx, hzz, hxz, lens) {
  const area = (1 + lens * hxx) * (1 + lens * hzz) - lens * lens * hxz * hxz;
  const focus = THREE.MathUtils.clamp(1 / Math.max(0.45, Math.abs(area)), 0.55, 1.8) - 1;
  return 1 + focus / (1 + Math.abs(focus));
}

function createWaterNormalMap() {
  const size = 128, pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      const a = 2 * Math.PI * (2 * u + 2 * v);
      const b = 2 * Math.PI * (3 * u - v);
      const c = 2 * Math.PI * (u - 3 * v);
      const dx = (2 * Math.cos(a) + 1.2 * Math.cos(b) + 0.3 * Math.cos(c)) / 3.5;
      const dz = (2 * Math.cos(a) - 0.4 * Math.cos(b) - 0.9 * Math.cos(c)) / 3.5;
      const i = (y * size + x) * 4;
      pixels[i] = 128 + dx * 40;
      pixels[i + 1] = 128 + dz * 40;
      pixels[i + 2] = 255;
      pixels[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function createRig() {
  const root = new THREE.Group();
  root.name = 'wave-interference-tank';
  const waterNormalMap = createWaterNormalMap();
  const mat = {
    base: new THREE.MeshStandardMaterial({ color: 0x20272c, metalness: 0.7, roughness: 0.38 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x16232a, metalness: 0.48, roughness: 0.49 }),
    barrier: new THREE.MeshStandardMaterial({ color: 0x27323a, metalness: 0.68, roughness: 0.33 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xb9a172, metalness: 0.88, roughness: 0.29 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xa2b4ba, metalness: 0.84, roughness: 0.28 }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x8dd2e4, metalness: 0, roughness: 0.16, transparent: true,
      opacity: 0.14, depthWrite: false, side: THREE.DoubleSide,
    }),
    water: new THREE.MeshPhysicalMaterial({
      color: 0xc6f4f8, metalness: 0, roughness: 0.14, transmission: 1,
      ior: 1.333, thickness: WATER_Y - WATER_BOTTOM, attenuationColor: 0x329eaf,
      attenuationDistance: 0.45, envMapIntensity: 0.7,
      normalMap: waterNormalMap, normalScale: new THREE.Vector2(0.12, 0.12),
      transparent: true, opacity: 0.8, depthWrite: false,
    }),
    waterBed: new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.68 }),
    glassEdges: new THREE.LineBasicMaterial({ color: 0xace6f2, transparent: true, opacity: 0.75 }),
    nodes: new THREE.LineBasicMaterial({ color: 0xffc97c, transparent: true, opacity: 0.9, depthWrite: false }),
  };
  mat.waterSides = mat.water.clone();
  mat.waterSides.roughness = 0.08;
  mat.waterSides.normalMap = null;
  mat.waterSides.vertexColors = true;
  function mesh(geometry, material, x = 0, y = 0, z = 0, parent = root) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    object.castShadow = true;
    parent.add(object);
    return object;
  }
  const box = (w, h, d, radius, material, x, y, z, parent = root) =>
    mesh(new RoundedBoxGeometry(w, h, d, 2, radius), material, x, y, z, parent);
  const cylinder = (r, h, material, x, y, z, parent = root, segments = 32) =>
    mesh(new THREE.CylinderGeometry(r, r, h, segments), material, x, y, z, parent);
  function torus(radius, tube, material, y) {
    const object = mesh(new THREE.TorusGeometry(radius, tube, 8, 96), material, 0, y, 0);
    object.rotation.x = Math.PI / 2;
  }

  const profile = [
    [0, 0], [1.60, 0], [1.67, 0.035], [BASE_RADIUS, 0.07],
    [BASE_RADIUS, 0.16], [1.67, 0.20], [0, 0.20],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const platform = mesh(new THREE.LatheGeometry(profile, 96), mat.base);
  platform.name = 'circular-instrument-platform';
  cylinder(1.675, 0.012, mat.brass, 0, 0.187, 0, root, 96);
  cylinder(1.632, 0.019, mat.dark, 0, 0.207, 0, root, 96);
  torus(1.60, 0.004, mat.brass, 0.219);

  box(TANK_LENGTH + 0.10, 0.10, TANK_WIDTH + 0.10, 0.022, mat.base, 0, 0.27, 0)
    .name = 'tank-metal-tray';
  box(TANK_LENGTH, 0.018, TANK_WIDTH, 0.008, mat.dark, 0, 0.329, 0)
    .name = 'tank-floor';
  for (const x of [-TANK_LENGTH / 2 - 0.01, TANK_LENGTH / 2 + 0.01]) {
    for (const z of [-TANK_WIDTH / 2 - 0.01, TANK_WIDTH / 2 + 0.01]) {
      cylinder(0.048, 0.018, mat.brass, x, 0.336, z);
      cylinder(0.026, WALL_TOP - 0.335, mat.brass, x, (WALL_TOP + 0.335) / 2, z);
      cylinder(0.032, 0.016, mat.brass, x, WALL_TOP + 0.008, z);
    }
  }
  for (const z of [-TANK_WIDTH / 2, TANK_WIDTH / 2]) {
    const wall = mesh(new THREE.BoxGeometry(TANK_LENGTH, BARRIER_HEIGHT, 0.014), mat.glass,
      0, (WALL_BOTTOM + WALL_TOP) / 2, z);
    wall.name = 'transparent-long-wall';
    wall.castShadow = false;
  }
  for (const x of [-TANK_LENGTH / 2, TANK_LENGTH / 2]) {
    const wall = mesh(new THREE.BoxGeometry(0.014, BARRIER_HEIGHT, TANK_WIDTH), mat.glass,
      x, (WALL_BOTTOM + WALL_TOP) / 2, 0);
    wall.name = 'transparent-end-wall';
    wall.castShadow = false;
  }
  const edgePoints = [];
  const addEdge = (a, b) => edgePoints.push(new THREE.Vector3(...a), new THREE.Vector3(...b));
  for (const y of [WALL_BOTTOM, WALL_TOP]) {
    for (const z of [-TANK_WIDTH / 2, TANK_WIDTH / 2]) {
      addEdge([-TANK_LENGTH / 2, y, z], [TANK_LENGTH / 2, y, z]);
    }
    for (const x of [-TANK_LENGTH / 2, TANK_LENGTH / 2]) {
      addEdge([x, y, -TANK_WIDTH / 2], [x, y, TANK_WIDTH / 2]);
    }
  }
  for (const x of [-TANK_LENGTH / 2, TANK_LENGTH / 2]) {
    for (const z of [-TANK_WIDTH / 2, TANK_WIDTH / 2]) addEdge([x, WALL_BOTTOM, z], [x, WALL_TOP, z]);
  }
  root.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(edgePoints), mat.glassEdges));

  const paddleX = -TANK_LENGTH / 2 + 0.08;
  const paddle = box(0.035, 0.20, TANK_WIDTH - 0.05, 0.009, mat.steel,
    paddleX, WATER_Y - 0.025, 0);
  paddle.name = 'plane-wave-paddle';

  const waterGeometry = new THREE.PlaneGeometry(WATER_LENGTH, WATER_WIDTH, GRID_X, GRID_Z).rotateX(-Math.PI / 2);
  const position = waterGeometry.getAttribute('position');
  const normal = waterGeometry.getAttribute('normal');
  position.setUsage(THREE.DynamicDrawUsage);
  normal.setUsage(THREE.DynamicDrawUsage);
  const surface = mesh(waterGeometry, mat.water, 0, WATER_Y, 0);
  surface.name = 'coherent-wave-surface';
  surface.castShadow = false;
  surface.frustumCulled = false;
  surface.userData.preserveAppearance = true;
  surface.renderOrder = 1;
  const coefficients = new Float32Array(position.count * 2);
  const heights = new Float32Array(position.count);
  const edgeDrop = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const distance = Math.min(WATER_LENGTH / 2 - Math.abs(position.getX(i)),
      WATER_WIDTH / 2 - Math.abs(position.getZ(i)));
    const t = 1 - THREE.MathUtils.clamp(distance / WATER_EDGE_RADIUS, 0, 1);
    edgeDrop[i] = WATER_EDGE_RADIUS * (1 - Math.sqrt(1 - t * t));
  }
  const bedGeometry = new THREE.PlaneGeometry(WATER_LENGTH, WATER_WIDTH, BED_GRID_X, BED_GRID_Z)
    .rotateX(-Math.PI / 2);
  const bedColors = new THREE.BufferAttribute(new Float32Array(bedGeometry.getAttribute('position').count * 3), 3);
  bedColors.setUsage(THREE.DynamicDrawUsage);
  bedGeometry.setAttribute('color', bedColors);
  const waterBed = mesh(bedGeometry, mat.waterBed, 0, WATER_BOTTOM + 0.0002, 0);
  waterBed.name = 'submerged-tank-floor';
  waterBed.castShadow = false;
  waterBed.userData.preserveAppearance = true;
  const bedColor = new THREE.Color(0x13566b);

  const stride = GRID_X + 1;
  const perimeter = [];
  for (let col = 0; col <= GRID_X; col++) perimeter.push(col);
  for (let row = 1; row <= GRID_Z; row++) perimeter.push(row * stride + GRID_X);
  for (let col = GRID_X - 1; col >= 0; col--) perimeter.push(GRID_Z * stride + col);
  for (let row = GRID_Z - 1; row > 0; row--) perimeter.push(row * stride);
  const sideVertex = new Int32Array(position.count).fill(-1);
  perimeter.forEach((vertex, i) => { sideVertex[vertex] = i; });
  const sideCurvature = new Float32Array(perimeter.length * 3);
  const sideGeometry = new THREE.BufferGeometry();
  const sideStride = SIDE_DEPTH_SEGMENTS + 1;
  const sidePositions = new THREE.BufferAttribute(new Float32Array(perimeter.length * sideStride * 3), 3);
  const sideColors = new THREE.BufferAttribute(new Float32Array(perimeter.length * sideStride * 3), 3);
  const sideIndices = [];
  for (let i = 0; i < perimeter.length; i++) {
    const vertex = perimeter[i], next = (i + 1) % perimeter.length;
    for (let depth = 0; depth <= SIDE_DEPTH_SEGMENTS; depth++) {
      const current = i * sideStride + depth, adjacent = next * sideStride + depth;
      sidePositions.setXYZ(current, position.getX(vertex),
        (WATER_BOTTOM - WATER_Y) * depth / SIDE_DEPTH_SEGMENTS, position.getZ(vertex));
      if (depth < SIDE_DEPTH_SEGMENTS) {
        sideIndices.push(current, adjacent, current + 1, current + 1, adjacent, adjacent + 1);
      }
    }
  }
  sidePositions.setUsage(THREE.DynamicDrawUsage);
  sideColors.setUsage(THREE.DynamicDrawUsage);
  sideGeometry.setAttribute('position', sidePositions);
  sideGeometry.setAttribute('color', sideColors);
  sideGeometry.setIndex(sideIndices);
  sideGeometry.computeVertexNormals();
  const sideNormals = sideGeometry.getAttribute('normal');
  const baseSideNormals = sideNormals.array.slice();
  const depthDecay = new Float32Array(sideStride);
  const anchoredDecay = new Float32Array(sideStride);
  const waterSides = mesh(sideGeometry, mat.waterSides, 0, WATER_Y, 0);
  waterSides.name = 'water-volume-sides';
  waterSides.castShadow = false;
  waterSides.frustumCulled = false;
  waterSides.userData.preserveAppearance = true;
  const sideTopColor = new THREE.Color(0xbde9ed), sideBottomColor = new THREE.Color(0x79becb);
  const bottomGeometry = new THREE.PlaneGeometry(WATER_LENGTH, WATER_WIDTH).rotateX(Math.PI / 2);
  bottomGeometry.setAttribute('color', new THREE.BufferAttribute(
    new Float32Array(bottomGeometry.getAttribute('position').count * 3).fill(1), 3,
  ));
  const waterBottom = mesh(bottomGeometry, mat.waterSides, 0, WATER_BOTTOM, 0);
  waterBottom.name = 'water-volume-bottom';
  waterBottom.castShadow = false;
  waterBottom.userData.preserveAppearance = true;

  const barrier = new THREE.Group();
  barrier.name = 'two-slit-barrier';
  root.add(barrier);
  const barrierSegments = ['negative', 'middle', 'positive'].map(name => {
    const segment = mesh(new THREE.BoxGeometry(0.052, BARRIER_HEIGHT, 1), mat.barrier,
      BARRIER_X, (WALL_BOTTOM + WALL_TOP) / 2, 0, barrier);
    segment.name = `barrier-${name}`;
    return segment;
  });
  const handles = {};
  const targets = {};
  const handleAxes = {};
  for (const [name, sign] of [['negative', -1], ['positive', 1]]) {
    const group = new THREE.Group();
    group.name = `slit-${name}-handle`;
    barrier.add(group);
    box(0.09, 0.025, 0.12, 0.008, mat.brass, 0, 0.0125, 0, group);
    cylinder(0.025, 0.055, mat.brass, 0, 0.052, 0, group, 24);
    cylinder(0.033, 0.012, mat.steel, 0, 0.085, 0, group, 24);
    handles[name] = group;
    targets[name] = new THREE.Box3();
    handleAxes[name] = {
      start: new THREE.Vector3(BARRIER_X, WALL_TOP + 0.052, sign * MODEL.minSeparation * WORLD_SCALE / 2),
      end: new THREE.Vector3(BARRIER_X, WALL_TOP + 0.052, sign * MODEL.maxSeparation * WORLD_SCALE / 2),
    };
  }

  const nodeGroup = new THREE.Group();
  nodeGroup.name = 'analytic-nodal-lines';
  nodeGroup.userData.framingIgnore = true;
  nodeGroup.visible = false;
  root.add(nodeGroup);
  const maxNodePairs = Math.ceil(MODEL.maxSeparation / MODEL.minWavelength);
  const nodeLines = [];
  for (let order = 0; order < maxNodePairs; order++) {
    for (const sign of [-1, 1]) {
      const geometry = new THREE.BufferGeometry();
      const points = new THREE.BufferAttribute(new Float32Array((NODE_SAMPLES + 1) * 3), 3);
      points.setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('position', points);
      geometry.setDrawRange(0, 0);
      const line = new THREE.Line(geometry, mat.nodes);
      line.name = `node-${order}-${sign}`;
      line.frustumCulled = false;
      nodeGroup.add(line);
      nodeLines.push({ order, sign, line, points });
    }
  }

  const anchors = [
    [-TANK_LENGTH / 2 + 0.08, WATER_Y + 0.06, 0],
    [BARRIER_X, WALL_TOP, 0],
    [0.76, WATER_Y, -0.10],
  ].map(([x, y, z]) => {
    const anchor = new THREE.Object3D();
    anchor.position.set(x, y, z);
    root.add(anchor);
    return anchor;
  });
  anchors.push(handles.positive);

  let experiment = createExperiment(), currentTime = 0;
  function setFrame(time) {
    if (!Number.isFinite(time)) throw new RangeError('Wave time must be finite');
    currentTime = time;
    const phase = 2 * Math.PI * time / wavePeriod(experiment);
    const cosTime = Math.cos(phase), sinTime = Math.sin(phase);
    const p = position.array, n = normal.array, c = bedColors.array;
    for (let i = 0; i < position.count; i++) {
      const height = coefficients[2 * i] * cosTime + coefficients[2 * i + 1] * sinTime;
      heights[i] = height * DISPLAY_AMPLITUDE;
      p[3 * i + 1] = heights[i] - edgeDrop[i];
    }
    const invX = GRID_X / WATER_LENGTH, invZ = GRID_Z / WATER_WIDTH;
    const refraction = 1 - 1 / mat.water.ior;
    for (let row = 0; row <= GRID_Z; row++) {
      for (let col = 0; col <= GRID_X; col++) {
        const index = row * stride + col;
        const left = row * stride + Math.max(0, col - 1);
        const right = row * stride + Math.min(GRID_X, col + 1);
        const back = Math.max(0, row - 1) * stride + col;
        const front = Math.min(GRID_Z, row + 1) * stride + col;
        const dx = (p[3 * right + 1] - p[3 * left + 1]) / (p[3 * right] - p[3 * left]);
        const dz = (p[3 * front + 1] - p[3 * back + 1]) / (p[3 * front + 2] - p[3 * back + 2]);
        const inverseLength = 1 / Math.hypot(dx, 1, dz);
        n[3 * index] = -dx * inverseLength;
        n[3 * index + 1] = inverseLength;
        n[3 * index + 2] = -dz * inverseLength;
        const sideIndex = sideVertex[index], isBedSample = row % 2 === 0 && col % 2 === 0;
        if (sideIndex < 0 && !isBedSample) continue;
        const curvatureRow = THREE.MathUtils.clamp(row, 1, GRID_Z - 1);
        const curvatureCol = THREE.MathUtils.clamp(col, 1, GRID_X - 1);
        const center = curvatureRow * stride + curvatureCol;
        const hxx = (heights[center - 1] - 2 * heights[center] + heights[center + 1]) * invX * invX;
        const hzz = (heights[center - stride] - 2 * heights[center] + heights[center + stride]) * invZ * invZ;
        const hxz = (heights[center + stride + 1] - heights[center + stride - 1] -
          heights[center - stride + 1] + heights[center - stride - 1]) * invX * invZ * 0.25;
        if (sideIndex >= 0) {
          sideCurvature[3 * sideIndex] = hxx;
          sideCurvature[3 * sideIndex + 1] = hzz;
          sideCurvature[3 * sideIndex + 2] = hxz;
        }
        if (!isBedSample) continue;
        // A shallow-water refraction Jacobian gives a qualitative caustic on the tank floor.
        const lens = (WATER_Y - WATER_BOTTOM + heights[index]) * refraction;
        const intensity = Math.abs(p[3 * index] - BARRIER_X) < 0.035
          ? 1 : refractedLight(hxx, hzz, hxz, lens);
        const light = 1 + 1.05 * (intensity - 1);
        const bedIndex = (row / 2) * (BED_GRID_X + 1) + col / 2;
        c[3 * bedIndex] = bedColor.r * light;
        c[3 * bedIndex + 1] = bedColor.g * light;
        c[3 * bedIndex + 2] = bedColor.b * light;
      }
    }
    for (let i = 0; i < perimeter.length; i++) {
      const vertex = perimeter[i];
      const height = heights[vertex], depth = WATER_Y - WATER_BOTTOM + height;
      const hxx = sideCurvature[3 * i], hzz = sideCurvature[3 * i + 1], hxz = sideCurvature[3 * i + 2];
      for (let layer = 0; layer <= SIDE_DEPTH_SEGMENTS; layer++) {
        const t = layer / SIDE_DEPTH_SEGMENTS, index = i * sideStride + layer;
        sidePositions.setY(index, height * anchoredDecay[layer] - edgeDrop[vertex] * (1 - t) +
          (WATER_BOTTOM - WATER_Y) * t);
        const blend = Math.max(0, 1 - layer / 2), normalIndex = 3 * index, surfaceIndex = 3 * vertex;
        const nx = THREE.MathUtils.lerp(baseSideNormals[normalIndex], n[surfaceIndex], blend);
        const ny = THREE.MathUtils.lerp(baseSideNormals[normalIndex + 1], n[surfaceIndex + 1], blend);
        const nz = THREE.MathUtils.lerp(baseSideNormals[normalIndex + 2], n[surfaceIndex + 2], blend);
        const normalLength = 1 / Math.hypot(nx, ny, nz);
        sideNormals.setXYZ(index, nx * normalLength, ny * normalLength, nz * normalLength);
        // A side view integrates refracted light along a short path even at the waterline.
        const lens = depth * refraction * (0.25 + 0.75 * t);
        const intensity = Math.abs(p[3 * vertex] - BARRIER_X) < 0.035
          ? 1 : refractedLight(hxx, hzz, hxz, lens);
        const light = 1 + 0.9 * (intensity - 1);
        const waveLight = 1 + 0.2 * height / DISPLAY_AMPLITUDE * depthDecay[layer];
        sideColors.setXYZ(index,
          THREE.MathUtils.lerp(THREE.MathUtils.lerp(sideTopColor.r, sideBottomColor.r, t) * light, 1, blend) * waveLight,
          THREE.MathUtils.lerp(THREE.MathUtils.lerp(sideTopColor.g, sideBottomColor.g, t) * light, 1, blend) * waveLight,
          THREE.MathUtils.lerp(THREE.MathUtils.lerp(sideTopColor.b, sideBottomColor.b, t) * light, 1, blend) * waveLight);
      }
    }
    waterNormalMap.offset.set(0.12 * sinTime, 0.08 * (1 - cosTime));
    paddle.position.x = paddleX + 0.014 * Math.sin(
      phase - 2 * Math.PI * (paddleX / WORLD_SCALE - MODEL.barrierX) / experiment.wavelength,
    );
    position.needsUpdate = true;
    normal.needsUpdate = true;
    bedColors.needsUpdate = true;
    sidePositions.needsUpdate = true;
    sideColors.needsUpdate = true;
    sideNormals.needsUpdate = true;
  }

  function setExperiment(next) {
    experiment = createExperiment(next);
    const k = 2 * Math.PI / (experiment.wavelength * WORLD_SCALE);
    const depth = WATER_Y - WATER_BOTTOM, bottomDecay = Math.exp(-k * depth);
    for (let layer = 0; layer <= SIDE_DEPTH_SEGMENTS; layer++) {
      const t = layer / SIDE_DEPTH_SEGMENTS;
      depthDecay[layer] = Math.exp(-k * depth * t);
      anchoredDecay[layer] = depthDecay[layer] - t * bottomDecay;
    }
    const halfGap = experiment.separation * WORLD_SCALE / 2;
    const halfSlit = MODEL.slitWidth * WORLD_SCALE / 2;
    const boundaries = [
      [-TANK_WIDTH / 2, -halfGap - halfSlit],
      [-halfGap + halfSlit, halfGap - halfSlit],
      [halfGap + halfSlit, TANK_WIDTH / 2],
    ];
    barrierSegments.forEach((segment, i) => {
      const [start, end] = boundaries[i];
      segment.position.z = (start + end) / 2;
      segment.scale.z = end - start;
    });
    for (const [name, sign] of [['negative', -1], ['positive', 1]]) {
      const z = sign * halfGap;
      handles[name].position.set(BARRIER_X, WALL_TOP, z);
      targets[name].min.set(BARRIER_X - 0.08, WALL_TOP, z - 0.09);
      targets[name].max.set(BARRIER_X + 0.08, WALL_TOP + 0.13, z + 0.09);
    }
    const temp = {};
    for (let i = 0; i < position.count; i++) {
      waveCoefficients(experiment, position.getX(i) / WORLD_SCALE - MODEL.barrierX,
        position.getZ(i) / WORLD_SCALE, temp);
      coefficients[2 * i] = temp.cos;
      coefficients[2 * i + 1] = temp.sin;
    }
    const downstream = WATER_LENGTH / (2 * WORLD_SCALE) - MODEL.barrierX;
    for (const { order, sign, line, points } of nodeLines) {
      let count = 0;
      if (order < nodePairCount(experiment)) {
        for (let i = 0; i <= NODE_SAMPLES; i++) {
          const x = 0.001 + (downstream - 0.001) * i / NODE_SAMPLES;
          const z = nodeZ(experiment, order, x);
          if (z > WATER_WIDTH / (2 * WORLD_SCALE)) break;
          points.setXYZ(count++, BARRIER_X + x * WORLD_SCALE, WATER_Y + 0.003,
            sign * z * WORLD_SCALE);
        }
      }
      points.needsUpdate = true;
      line.geometry.setDrawRange(0, count);
      line.visible = count > 1;
    }
    setFrame(currentTime);
    return experiment;
  }

  function setNodesVisible(visible) {
    if (typeof visible !== 'boolean') throw new TypeError('Nodal-line visibility must be a boolean');
    nodeGroup.visible = visible;
  }
  setExperiment(experiment);

  const safety = [];
  for (let i = 0; i < 64; i++) {
    const angle = i * Math.PI / 32, radius = FLOOR_SCALE * 1.263;
    safety.push(radius * Math.cos(angle), -0.012, radius * Math.sin(angle));
  }
  const bounds = new THREE.Box3().setFromObject(root);
  return {
    root,
    bounds: { top: bounds.max.y + 0.04, bottom: Math.min(0, bounds.min.y), halfW: BASE_RADIUS },
    parts: [], joints: anchors, mat,
    framingSafety: { points: safety, radius: 0.02 },
    body: {
      surface, waterSides, waterBottom, waterBed, paddle, perimeter,
      barrierSegments, handles, targets, handleAxes, nodeGroup, nodeLines,
      setExperiment, setFrame, setNodesVisible,
      get experiment() { return experiment; },
      get time() { return currentTime; },
    },
  };
}
