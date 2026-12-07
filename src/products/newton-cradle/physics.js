export const MODEL = Object.freeze({
  count: 5,
  mass: 0.5,
  length: 1.15,
  radius: 0.14,
  gravity: 9.81,
  minAngle: 10,
  maxAngle: 45,
  cycles: 4,
  sampleRate: 480,
});

export const DEFAULT_ANGLE = 35;
export const DEFAULT_COUNT = 1;

const DEG = Math.PI / 180;

function step(angle, velocity, dt) {
  const acceleration = (a) => -MODEL.gravity / MODEL.length * Math.sin(a);
  const a1 = velocity;
  const v1 = acceleration(angle);
  const a2 = velocity + v1 * dt / 2;
  const v2 = acceleration(angle + a1 * dt / 2);
  const a3 = velocity + v2 * dt / 2;
  const v3 = acceleration(angle + a2 * dt / 2);
  const a4 = velocity + v3 * dt;
  const v4 = acceleration(angle + a3 * dt);
  return [
    angle + dt * (a1 + 2 * a2 + 2 * a3 + a4) / 6,
    velocity + dt * (v1 + 2 * v2 + 2 * v3 + v4) / 6,
  ];
}

function quarterPeriod(angle) {
  // The nonlinear pendulum period uses the complete elliptic integral K(sin(angle/2)).
  const intervals = 128;
  const k2 = Math.sin(angle / 2) ** 2;
  const h = Math.PI / (2 * intervals);
  let sum = 0;
  for (let i = 0; i <= intervals; i++) {
    const weight = i === 0 || i === intervals ? 1 : i % 2 ? 4 : 2;
    sum += weight / Math.sqrt(1 - k2 * Math.sin(i * h) ** 2);
  }
  return Math.sqrt(MODEL.length / MODEL.gravity) * h * sum / 3;
}

export function simulate(angle = DEFAULT_ANGLE, count = DEFAULT_COUNT) {
  if (!Number.isFinite(angle) || angle < MODEL.minAngle || angle > MODEL.maxAngle) {
    throw new RangeError(`Release angle must be between ${MODEL.minAngle} and ${MODEL.maxAngle} degrees`);
  }
  if (!Number.isInteger(count) || count < 1 || count > 3) {
    throw new RangeError('The released group must contain 1, 2, or 3 balls');
  }

  const radians = angle * DEG;
  const quarter = quarterPeriod(radians);
  let state = [-radians, 0];
  const samples = [...state];
  for (let i = 1; i / MODEL.sampleRate < quarter; i++) {
    state = step(state[0], state[1], 1 / MODEL.sampleRate);
    samples.push(...state);
  }
  return {
    angle,
    count,
    quarter,
    period: quarter * 4,
    peakVelocity: Math.sqrt(2 * MODEL.gravity / MODEL.length * (1 - Math.cos(radians))),
    samples: new Float64Array(samples),
  };
}

export function sample(experiment, time, out = {
  angles: new Float64Array(MODEL.count),
  velocities: new Float64Array(MODEL.count),
}) {
  if (!Number.isFinite(time) || time < 0) {
    throw new RangeError('Time must be a non-negative finite number');
  }
  const { quarter, period, count } = experiment;
  const phase = time % period;
  let side, localTime, angleSign, velocitySign;
  if (phase < quarter) {
    side = 'left'; localTime = phase; angleSign = 1; velocitySign = 1;
  } else if (phase < 2 * quarter) {
    side = 'right'; localTime = 2 * quarter - phase; angleSign = -1; velocitySign = 1;
  } else if (phase < 3 * quarter) {
    side = 'right'; localTime = phase - 2 * quarter; angleSign = -1; velocitySign = -1;
  } else {
    side = 'left'; localTime = 4 * quarter - phase; angleSign = 1; velocitySign = -1;
  }

  let angle, velocity;
  if (quarter - localTime <= Number.EPSILON * Math.max(time, period)) {
    angle = 0;
    velocity = experiment.peakVelocity;
  } else {
    const frame = Math.min(Math.floor(localTime * MODEL.sampleRate), experiment.samples.length / 2 - 1);
    const dt = localTime - frame / MODEL.sampleRate;
    [angle, velocity] = step(experiment.samples[frame * 2], experiment.samples[frame * 2 + 1], dt);
  }

  out.angles.fill(0);
  out.velocities.fill(0);
  const start = side === 'left' ? 0 : MODEL.count - count;
  for (let i = start; i < start + count; i++) {
    out.angles[i] = angleSign * angle;
    out.velocities[i] = velocitySign * velocity;
  }
  out.side = side;
  return out;
}

export function positions(state) {
  return Array.from(state.angles, (angle, i) => ({
    x: (i - (MODEL.count - 1) / 2) * MODEL.radius * 2 + MODEL.length * Math.sin(angle),
    y: -MODEL.length * Math.cos(angle),
  }));
}

export function energy(state) {
  let total = 0;
  for (let i = 0; i < MODEL.count; i++) {
    const angle = state.angles[i];
    const velocity = state.velocities[i];
    total += MODEL.mass * MODEL.gravity * MODEL.length * (1 - Math.cos(angle));
    total += 0.5 * MODEL.mass * MODEL.length ** 2 * velocity ** 2;
  }
  return total;
}

export function horizontalMomentum(state) {
  let total = 0;
  for (let i = 0; i < MODEL.count; i++) {
    total += MODEL.mass * MODEL.length * Math.cos(state.angles[i]) * state.velocities[i];
  }
  return total;
}
