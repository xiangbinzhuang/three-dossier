export const MODEL = Object.freeze({
  side: 0.32,
  thickness: 0.001,
  young: 200e9,
  density: 7850,
  poisson: 0.3,
  grainCount: 4800,
  duration: 24,
  stepRate: 120,
  sampleRate: 12,
  fieldResolution: 128,
  margin: 0.003,
  displayHz: 1,
  deflectionGain: 60,
  driveStart: 2,
  driveRise: 3,
  compareStart: 17,
  transportGain: 0.7,
  flightFraction: 0.6,
  hopHeight: 0.035,
});

export const MODES = Object.freeze({
  'one-three': Object.freeze({ id: 'one-three', m: 1, n: 3 }),
  'two-four': Object.freeze({ id: 'two-four', m: 2, n: 4 }),
  'three-five': Object.freeze({ id: 'three-five', m: 3, n: 5 }),
});
export const DEFAULT_MODE = 'three-five';
export const DEFAULT_MIX = 1;
export const DEFAULT_DRIVE = 50;
export const EXCITERS = Object.freeze([
  Object.freeze({ u: 0.33, v: 0.76 }),
  Object.freeze({ u: 0.76, v: 0.33 }),
]);
const caches = new WeakMap();
const STRIDE = MODEL.grainCount * 2;
const FRAMES = MODEL.duration * MODEL.sampleRate;
const PI = Math.PI;

export function demonstration(time) {
  if (!Number.isFinite(time) || time < 0 || time > MODEL.duration) throw new RangeError('Time is outside the Chladni demonstration');
  const ramp = Math.max(0, Math.min(1, (time - MODEL.driveStart) / MODEL.driveRise));
  const contour = Math.max(0, Math.min(1, (time - MODEL.compareStart) / 2));
  return {
    step: time < MODEL.driveStart ? 0 : time < MODEL.driveStart + MODEL.driveRise ? 1 : time < MODEL.compareStart ? 2 : 3,
    envelope: ramp * ramp * (3 - 2 * ramp),
    contour: contour * contour * (3 - 2 * contour),
  };
}

export function flight(time, phase) {
  if (time <= MODEL.driveStart) return 0;
  const cycle = (time - MODEL.driveStart) * MODEL.displayHz + phase;
  const fraction = (cycle - Math.floor(cycle)) / MODEL.flightFraction;
  return fraction < 1 ? 4 * fraction * (1 - fraction) : 0;
}

function modeFor(id) {
  if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(MODES, id)) {
    throw new RangeError(`Unknown Chladni mode: ${String(id)}`);
  }
  return MODES[id];
}

function checkMix(mix) {
  if (!Number.isFinite(mix) || mix < -1 || mix > 1) throw new RangeError('Mode mix must be between -1 and 1');
}

export function random(index, salt = 0) {
  let value = (index + 1) ^ Math.imul(salt + 1, 0x9e3779b9);
  value = Math.imul(value ^ (value >>> 16), 0x21f0aaad);
  value = Math.imul(value ^ (value >>> 15), 0x735a2d97);
  return ((value ^ (value >>> 15)) >>> 0) / 4294967296;
}

function shape(mode, mix, u, v, out) {
  const { m, n } = mode;
  const smu = Math.sin(m * PI * u), snu = Math.sin(n * PI * u);
  const smv = Math.sin(m * PI * v), snv = Math.sin(n * PI * v);
  const scale = 1 / Math.hypot(1, mix);
  out.value = (smu * snv + mix * snu * smv) * scale;
  out.du = PI * (m * Math.cos(m * PI * u) * snv + mix * n * Math.cos(n * PI * u) * smv) * scale;
  out.dv = PI * (n * smu * Math.cos(n * PI * v) + mix * m * snu * Math.cos(m * PI * v)) * scale;
  return out;
}

export function modeShape(id, mix, u, v, out = {}) {
  const mode = modeFor(id);
  checkMix(mix);
  if (!Number.isFinite(u) || !Number.isFinite(v) || u < 0 || u > 1 || v < 0 || v > 1) {
    throw new RangeError('Plate coordinates must be between 0 and 1');
  }
  return shape(mode, mix, u, v, out);
}

export function frequency(id) {
  const { m, n } = modeFor(id);
  const { young, thickness, density, poisson, side } = MODEL;
  const rigidity = young * thickness ** 3 / (12 * (1 - poisson ** 2));
  return PI / (2 * side ** 2) * Math.sqrt(rigidity / (density * thickness)) * (m ** 2 + n ** 2);
}

export function createExperiment(id = DEFAULT_MODE, mix = DEFAULT_MIX, drive = DEFAULT_DRIVE) {
  const mode = modeFor(id);
  checkMix(mix);
  if (!Number.isFinite(drive) || drive < 10 || drive > 80) throw new RangeError('Drive amplitude must be between 10 and 80 micrometres');
  const { u, v } = EXCITERS[0];
  const a = shape(mode, 0, u, v, {}).value, b = shape(mode, 0, v, u, {}).value;
  const determinant = a * a - b * b;
  if (Math.abs(determinant) < 1e-6) throw new Error('Actuator positions cannot span this modal pair');
  // Two off-center forces span the degenerate modes, including modes with a center node.
  const firstForce = (a - b * mix) / determinant, secondForce = (a * mix - b) / determinant;
  const forceScale = Math.max(Math.abs(firstForce), Math.abs(secondForce));
  const forcing = Object.freeze([firstForce / forceScale, secondForce / forceScale]);
  const experiment = Object.freeze({ mode, mix, drive, frequency: frequency(id), forcing });
  const { grainCount, fieldResolution: N, margin } = MODEL;
  const current = new Float64Array(STRIDE), thresholds = new Float32Array(grainCount);
  const phases = new Float32Array(grainCount);
  for (let i = 0; i < grainCount; i++) {
    current[i * 2] = Math.max(margin, Math.min(1 - margin, (i % 80 + 0.1 + 0.8 * random(i)) / 80));
    current[i * 2 + 1] = Math.max(margin, Math.min(1 - margin, (Math.floor(i / 80) + 0.1 + 0.8 * random(i, 1)) / 60));
    thresholds[i] = 0.014 + 0.026 * random(i, 2);
    phases[i] = random(i, 13);
  }
  const field = new Float32Array((N + 1) ** 2 * 3), point = {};
  for (let y = 0; y <= N; y++) {
    for (let x = 0; x <= N; x++) {
      shape(mode, mix, x / N, y / N, point);
      field.set([point.value, point.du, point.dv], (y * (N + 1) + x) * 3);
    }
  }
  const frames = new Float32Array((FRAMES + 1) * STRIDE);
  frames.set(current);
  caches.set(experiment, {
    current, frames, thresholds, phases, field, last: 0,
    mobility: 0.018 * (drive / DEFAULT_DRIVE) ** 2 * MODEL.transportGain / MODEL.flightFraction,
  });
  return experiment;
}

export function driveForces(experiment, time) {
  if (!caches.has(experiment)) throw new TypeError('Expected a Chladni experiment');
  const signal = demonstration(time).envelope * experiment.drive / 80 * Math.sin(2 * PI * MODEL.displayHz * time);
  return experiment.forcing.map((force) => force * signal);
}

function interpolate(field, u, v, out) {
  const N = MODEL.fieldResolution;
  const x = u * N, y = v * N;
  const ix = Math.min(N - 1, Math.floor(x)), iy = Math.min(N - 1, Math.floor(y));
  const fx = x - ix, fy = y - iy;
  const a = (iy * (N + 1) + ix) * 3, b = a + 3, c = a + (N + 1) * 3, d = c + 3;
  for (let k = 0; k < 3; k++) {
    out[k] = (field[a + k] * (1 - fx) + field[b + k] * fx) * (1 - fy)
      + (field[c + k] * (1 - fx) + field[d + k] * fx) * fy;
  }
}

function advance(cache) {
  const { current, field, thresholds, phases, mobility } = cache;
  const dt = 1 / MODEL.stepRate, margin = MODEL.margin;
  const first = new Float64Array(3), midpoint = new Float64Array(3);
  const clamp = (x) => Math.max(margin, Math.min(1 - margin, x));
  for (let step = 0; step < MODEL.stepRate / MODEL.sampleRate; step++) {
    const time = (cache.last * MODEL.stepRate / MODEL.sampleRate + step + 0.5) / MODEL.stepRate;
    const { envelope } = demonstration(time);
    if (envelope === 0) continue;
    const strength = mobility * envelope ** 2 * dt;
    for (let i = 0; i < MODEL.grainCount; i++) {
      if (flight(time, phases[i]) === 0) continue;
      const offset = i * 2, u = current[offset], v = current[offset + 1];
      interpolate(field, u, v, first);
      if (Math.abs(first[0]) <= thresholds[i]) continue;
      const factor = -strength * first[0];
      interpolate(field, clamp(u + first[1] * factor / 2), clamp(v + first[2] * factor / 2), midpoint);
      current[offset] = clamp(u - strength * midpoint[0] * midpoint[1]);
      current[offset + 1] = clamp(v - strength * midpoint[0] * midpoint[2]);
    }
  }
  cache.last++;
  cache.frames.set(current, cache.last * STRIDE);
}

export function sample(experiment, time, out = new Float32Array(STRIDE)) {
  const cache = caches.get(experiment);
  if (!cache) throw new TypeError('Expected a Chladni experiment');
  if (!Number.isFinite(time) || time < 0 || time > MODEL.duration) throw new RangeError('Time is outside the Chladni experiment');
  if (!(out instanceof Float32Array) || out.length !== STRIDE) throw new TypeError('Invalid sand position buffer');
  const frame = time * MODEL.sampleRate, start = Math.floor(frame), finish = Math.ceil(frame);
  while (cache.last < finish) advance(cache);
  const fraction = frame - start, a = start * STRIDE, b = finish * STRIDE;
  for (let i = 0; i < STRIDE; i++) out[i] = cache.frames[a + i] * (1 - fraction) + cache.frames[b + i] * fraction;
  return out;
}

export function measure(experiment, positions) {
  if (!caches.has(experiment)) throw new TypeError('Expected a Chladni experiment');
  if (!(positions instanceof Float32Array) || positions.length !== STRIDE) throw new TypeError('Invalid sand position buffer');
  let energy = 0, nearNodes = 0;
  const point = {};
  for (let i = 0; i < positions.length; i += 2) {
    shape(experiment.mode, experiment.mix, positions[i], positions[i + 1], point);
    energy += point.value ** 2;
    if (Math.abs(point.value) < 0.06) nearNodes++;
  }
  return { energy: energy / MODEL.grainCount, nearNodes: nearNodes / MODEL.grainCount };
}

export function nodalSegments(experiment) {
  const cache = caches.get(experiment);
  if (!cache) throw new TypeError('Expected a Chladni experiment');
  const N = MODEL.fieldResolution, points = [], corners = [[], [], [], []];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      for (const [k, dx, dy] of [[0, 0, 0], [1, 1, 0], [2, 1, 1], [3, 0, 1]]) {
        corners[k] = [(x + dx) / N, (y + dy) / N, cache.field[((y + dy) * (N + 1) + x + dx) * 3]];
      }
      for (const triangle of [[0, 1, 2], [0, 2, 3]]) {
        const hits = [];
        for (let edge = 0; edge < 3; edge++) {
          const a = corners[triangle[edge]], b = corners[triangle[(edge + 1) % 3]];
          if ((a[2] >= 0) === (b[2] >= 0)) continue;
          const fraction = a[2] / (a[2] - b[2]);
          hits.push(a[0] + (b[0] - a[0]) * fraction, a[1] + (b[1] - a[1]) * fraction);
        }
        if (hits.length === 4 && Math.hypot(hits[0] - hits[2], hits[1] - hits[3]) > 1e-9) points.push(...hits);
      }
    }
  }
  return new Float32Array(points);
}
