export const MODEL = Object.freeze({
  mass: 1,
  gravity: 9.81,
  offset: 0.62,
  radius: 0.36,
  thickness: 0.12,
  axialInertia: 0.36 ** 2 / 2,
  transverseInertia: 0.62 ** 2 + 0.36 ** 2 / 4 + 0.12 ** 2 / 12,
  minSpeed: 600,
  maxSpeed: 2400,
  minAngle: 15,
  maxAngle: 70,
  duration: 24,
  sampleRate: 60,
});

export const DEFAULT_SPEED = 1200;
export const DEFAULT_ANGLE = 40;
const SUBSTEPS = 8;
const TORQUE = MODEL.mass * MODEL.gravity * MODEL.offset;
const k1 = new Float64Array(7), k2 = new Float64Array(7);
const k3 = new Float64Array(7), k4 = new Float64Array(7);
const scratch = new Float64Array(7), direction = new Float64Array(3);

export function axis(state, out = new Float64Array(3)) {
  const [x, y, z, w] = state;
  const norm = x * x + y * y + z * z + w * w;
  out[0] = 2 * (x * y - z * w) / norm;
  out[1] = (w * w + y * y - x * x - z * z) / norm;
  out[2] = 2 * (y * z + x * w) / norm;
  return out;
}

function derivatives(state, out) {
  const [x, y, z, w, lx, ly, lz] = state;
  const [nx, ny, nz] = axis(state, direction);
  const parallel = lx * nx + ly * ny + lz * nz;
  const wx = (lx - parallel * nx) / MODEL.transverseInertia;
  const wy = (ly - parallel * ny) / MODEL.transverseInertia;
  const wz = (lz - parallel * nz) / MODEL.transverseInertia;
  // Transport the axis without axial spin; the constant spin phase is applied separately.
  out[0] = (wx * w + wy * z - wz * y) / 2;
  out[1] = (-wx * z + wy * w + wz * x) / 2;
  out[2] = (wx * y - wy * x + wz * w) / 2;
  out[3] = -(wx * x + wy * y + wz * z) / 2;
  out[4] = TORQUE * nz;
  out[5] = 0;
  out[6] = -TORQUE * nx;
}

function step(state, dt) {
  derivatives(state, k1);
  for (let i = 0; i < 7; i++) scratch[i] = state[i] + dt * k1[i] / 2;
  derivatives(scratch, k2);
  for (let i = 0; i < 7; i++) scratch[i] = state[i] + dt * k2[i] / 2;
  derivatives(scratch, k3);
  for (let i = 0; i < 7; i++) scratch[i] = state[i] + dt * k3[i];
  derivatives(scratch, k4);
  for (let i = 0; i < 7; i++) state[i] += dt * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]) / 6;
  const norm = Math.hypot(state[0], state[1], state[2], state[3]);
  if (!Number.isFinite(norm) || norm === 0) throw new Error('Gyroscope integration produced an invalid orientation');
  for (let i = 0; i < 4; i++) state[i] /= norm;
}

export function simulate(speed = DEFAULT_SPEED, angle = DEFAULT_ANGLE, launch = 'release') {
  if (!Number.isFinite(speed) || speed < MODEL.minSpeed || speed > MODEL.maxSpeed) {
    throw new RangeError(`Initial spin must be between ${MODEL.minSpeed} and ${MODEL.maxSpeed} rpm`);
  }
  if (!Number.isFinite(angle) || angle < MODEL.minAngle || angle > MODEL.maxAngle) {
    throw new RangeError(`Initial tilt must be between ${MODEL.minAngle} and ${MODEL.maxAngle} degrees`);
  }
  if (launch !== 'release' && launch !== 'steady') throw new RangeError(`Unknown gyroscope launch: ${launch}`);
  const theta = angle * Math.PI / 180;
  const spin = speed * Math.PI / 30;
  const momentum = MODEL.axialInertia * spin;
  const discriminant = momentum ** 2 - 4 * MODEL.transverseInertia * TORQUE * Math.cos(theta);
  if (discriminant < 0) throw new RangeError('Spin is too slow for steady precession at this tilt');
  const steadyRate = 2 * TORQUE / (momentum + Math.sqrt(discriminant));
  const rate = launch === 'steady' ? steadyRate : 0;
  const parallel = momentum - MODEL.transverseInertia * rate * Math.cos(theta);
  const state = new Float64Array([
    0, 0, -Math.sin(theta / 2), Math.cos(theta / 2),
    parallel * Math.sin(theta),
    MODEL.transverseInertia * rate + parallel * Math.cos(theta),
    0,
  ]);
  const frames = MODEL.duration * MODEL.sampleRate;
  const trajectory = new Float64Array((frames + 1) * 7);
  trajectory.set(state);
  for (let frame = 1; frame <= frames; frame++) {
    for (let i = 0; i < SUBSTEPS; i++) step(state, 1 / (MODEL.sampleRate * SUBSTEPS));
    trajectory.set(state, frame * 7);
  }
  return { speed, angle, launch, spin, momentum, steadyRate, trajectory };
}

export function sample(experiment, time, out = new Float64Array(7)) {
  if (!Number.isFinite(time) || time < 0 || time > MODEL.duration) {
    throw new RangeError('Time is outside the gyroscope simulation');
  }
  const frame = time * MODEL.sampleRate;
  const lower = Math.floor(frame);
  const fraction = frame - lower;
  for (let i = 0; i < 7; i++) out[i] = experiment.trajectory[lower * 7 + i];
  if (fraction > 0) {
    const steps = Math.floor(fraction * SUBSTEPS);
    for (let i = 0; i < steps; i++) step(out, 1 / (MODEL.sampleRate * SUBSTEPS));
    const remaining = fraction - steps / SUBSTEPS;
    if (remaining > 0) step(out, remaining / MODEL.sampleRate);
  }
  return out;
}

export function energy(state) {
  const [nx, ny, nz] = axis(state);
  const [, , , , lx, ly, lz] = state;
  const parallel = lx * nx + ly * ny + lz * nz;
  const transverse = (lx - parallel * nx) ** 2 + (ly - parallel * ny) ** 2 + (lz - parallel * nz) ** 2;
  return transverse / (2 * MODEL.transverseInertia) +
    parallel ** 2 / (2 * MODEL.axialInertia) + TORQUE * ny;
}

export function precessionRate(state) {
  const [nx, ny, nz] = axis(state);
  const parallel = state[4] * nx + state[5] * ny + state[6] * nz;
  return (state[5] - parallel * ny) / (MODEL.transverseInertia * (nx * nx + nz * nz));
}
