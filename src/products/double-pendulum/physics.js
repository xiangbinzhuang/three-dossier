export const MODEL = Object.freeze({
  length1: 0.75,
  length2: 0.75,
  mass1: 1,
  mass2: 1,
  gravity: 9.81,
  angle2: -20,
  duration: 24,
  sampleRate: 60,
});

export const DEFAULT_ANGLE = 120;
export const DEFAULT_DIFFERENCE = 0.1;

const SUBSTEPS = 4;
const DEG = Math.PI / 180;
const k1 = new Float64Array(4);
const k2 = new Float64Array(4);
const k3 = new Float64Array(4);
const k4 = new Float64Array(4);
const scratch = new Float64Array(4);

function derivatives(state, out) {
  const [a1, w1, a2, w2] = state;
  const { length1: l1, length2: l2, mass1: m1, mass2: m2, gravity: g } = MODEL;
  const d = a1 - a2;
  const denominator = 2 * m1 + m2 - m2 * Math.cos(2 * d);

  out[0] = w1;
  out[1] = (
    -g * (2 * m1 + m2) * Math.sin(a1)
    - m2 * g * Math.sin(a1 - 2 * a2)
    - 2 * m2 * Math.sin(d) * (w2 * w2 * l2 + w1 * w1 * l1 * Math.cos(d))
  ) / (l1 * denominator);
  out[2] = w2;
  out[3] = 2 * Math.sin(d) * (
    w1 * w1 * l1 * (m1 + m2)
    + g * (m1 + m2) * Math.cos(a1)
    + w2 * w2 * l2 * m2 * Math.cos(d)
  ) / (l2 * denominator);
}

function step(state, dt) {
  derivatives(state, k1);
  for (let i = 0; i < 4; i++) scratch[i] = state[i] + k1[i] * dt / 2;
  derivatives(scratch, k2);
  for (let i = 0; i < 4; i++) scratch[i] = state[i] + k2[i] * dt / 2;
  derivatives(scratch, k3);
  for (let i = 0; i < 4; i++) scratch[i] = state[i] + k3[i] * dt;
  derivatives(scratch, k4);
  for (let i = 0; i < 4; i++) {
    state[i] += dt * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]) / 6;
  }
}

function integrate(angle) {
  const frames = MODEL.duration * MODEL.sampleRate;
  const dt = 1 / (MODEL.sampleRate * SUBSTEPS);
  const trajectory = new Float64Array((frames + 1) * 4);
  const state = new Float64Array([angle * DEG, 0, MODEL.angle2 * DEG, 0]);
  trajectory.set(state);
  for (let frame = 1; frame <= frames; frame++) {
    for (let i = 0; i < SUBSTEPS; i++) step(state, dt);
    trajectory.set(state, frame * 4);
  }
  return trajectory;
}

export function simulate(angle = DEFAULT_ANGLE, difference = DEFAULT_DIFFERENCE) {
  if (!Number.isFinite(angle) || angle < -160 || angle > 160) {
    throw new RangeError('Initial angle must be between -160 and 160 degrees');
  }
  if (!Number.isFinite(difference) || difference < 0 || difference > 5) {
    throw new RangeError('Initial angle difference must be between 0 and 5 degrees');
  }
  return {
    primary: integrate(angle),
    comparison: integrate(angle + difference),
  };
}

export function sample(trajectory, time, out = new Float64Array(4)) {
  if (!Number.isFinite(time) || time < 0 || time > MODEL.duration) {
    throw new RangeError('Time is outside the simulation');
  }
  const frame = time * MODEL.sampleRate;
  const lower = Math.floor(frame);
  const fraction = frame - lower;
  for (let i = 0; i < 4; i++) out[i] = trajectory[lower * 4 + i];
  if (fraction > 0) {
    // Integrate the fractional frame instead of interpolating high-speed motion.
    const steps = Math.ceil(fraction * SUBSTEPS);
    const dt = fraction / (MODEL.sampleRate * steps);
    for (let i = 0; i < steps; i++) step(out, dt);
  }
  return out;
}

export function positions(state) {
  const [a1, , a2] = state;
  const x1 = MODEL.length1 * Math.sin(a1);
  const y1 = -MODEL.length1 * Math.cos(a1);
  return {
    x1,
    y1,
    x2: x1 + MODEL.length2 * Math.sin(a2),
    y2: y1 - MODEL.length2 * Math.cos(a2),
  };
}

export function energy(state) {
  const [a1, w1, a2, w2] = state;
  const { length1: l1, length2: l2, mass1: m1, mass2: m2, gravity: g } = MODEL;
  const kinetic = 0.5 * (m1 + m2) * l1 * l1 * w1 * w1
    + 0.5 * m2 * l2 * l2 * w2 * w2
    + m2 * l1 * l2 * w1 * w2 * Math.cos(a1 - a2);
  const potential = -(m1 + m2) * g * l1 * Math.cos(a1) - m2 * g * l2 * Math.cos(a2);
  return kinetic + potential;
}
