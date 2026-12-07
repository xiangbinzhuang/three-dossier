export const MODEL = Object.freeze({
  halfLength: 0.39,
  halfHeight: 0.10,
  halfDepth: 0.13,
  magnetY: 0.78,
  plateTop: 0.51,
  needleY: 0.584,
  compassRadius: 1.16,
  minGap: 0.18,
  maxGap: 0.90,
  duration: 12,
  sampleRate: 240,
  damping: 2.8,
  torque: 12,
  fieldRadius: 1.82,
  fieldTop: 2.05,
});
export const DEFAULT_GAP = 0.42;
export const COMPASSES = Object.freeze(Array.from({ length: 8 }, (_, i) => {
  const azimuth = Math.PI / 8 + i * Math.PI / 4;
  return Object.freeze({
    x: MODEL.compassRadius * Math.cos(azimuth),
    y: MODEL.needleY,
    z: MODEL.compassRadius * Math.sin(azimuth),
    initialAngle: azimuth + 0.25,
  });
}));

const FIELD_EPSILON = 1e-8;
const STEP = 0.018;
const LIMIT = 900;

export function createExperiment({ configuration = 'single', gap = DEFAULT_GAP, polarity = 1 } = {}) {
  if (!['single', 'unlike', 'like'].includes(configuration)) {
    throw new RangeError(`Unknown magnetic configuration: ${configuration}`);
  }
  if (!Number.isFinite(gap) || gap < MODEL.minGap || gap > MODEL.maxGap) {
    throw new RangeError(`Magnet gap must be between ${MODEL.minGap} and ${MODEL.maxGap}`);
  }
  if (polarity !== 1 && polarity !== -1) throw new RangeError('Magnet polarity must be 1 or -1');
  const offset = MODEL.halfLength + gap / 2;
  const magnets = configuration === 'single'
    ? [{ x: 0, direction: -polarity }]
    : [
      { x: -offset, direction: -polarity },
      { x: offset, direction: configuration === 'unlike' ? -polarity : polarity },
    ];
  const faces = magnets.flatMap(magnet => [-1, 1].map(end => ({
    x: magnet.x + end * MODEL.halfLength,
    density: end * magnet.direction / (4 * MODEL.halfHeight * MODEL.halfDepth),
  })));
  return { configuration, gap, polarity, magnets, faces };
}

export function insideMagnet(experiment, point, margin = 0) {
  return experiment.magnets.some(magnet =>
    Math.abs(point.x - magnet.x) <= MODEL.halfLength + margin &&
    Math.abs(point.y - MODEL.magnetY) <= MODEL.halfHeight + margin &&
    Math.abs(point.z) <= MODEL.halfDepth + margin);
}

function edgeIntegral(lower, upper, distance) {
  if (distance === 0) {
    return lower > 0 ? Math.log(upper / lower) : Math.log(lower / upper);
  }
  return Math.asinh(upper / distance) - Math.asinh(lower / distance);
}

function sumField(experiment, point, target) {
  target.x = 0; target.y = 0; target.z = 0;
  const y0 = point.y - MODEL.magnetY - MODEL.halfHeight;
  const y1 = y0 + 2 * MODEL.halfHeight;
  const z0 = point.z - MODEL.halfDepth, z1 = z0 + 2 * MODEL.halfDepth;
  for (const face of experiment.faces) {
    const x = point.x - face.x;
    // Integrate the uniform rectangular face, without point-source bends near its surface.
    const solidAngle = (y, z) => Math.atan(y * z / (x * Math.hypot(x, y, z)));
    const normal = x === 0 ? 0
      : solidAngle(y1, z1) - solidAngle(y0, z1) - solidAngle(y1, z0) + solidAngle(y0, z0);
    target.x += face.density * normal;
    target.y += face.density * (
      edgeIntegral(z0, z1, Math.hypot(x, y0)) - edgeIntegral(z0, z1, Math.hypot(x, y1)));
    target.z += face.density * (
      edgeIntegral(y0, y1, Math.hypot(x, z0)) - edgeIntegral(y0, y1, Math.hypot(x, z1)));
  }
  return target;
}

export function fieldAt(experiment, point, target = {}) {
  if (![point.x, point.y, point.z].every(Number.isFinite)) {
    throw new RangeError('Magnetic field coordinates must be finite');
  }
  if (insideMagnet(experiment, point)) {
    throw new RangeError('The magnetic model is defined only outside the magnets');
  }
  return sumField(experiment, point, target);
}

function directionAt(experiment, point, sign) {
  if (insideMagnet(experiment, point, 0.002)) return { stop: 'magnet' };
  const field = sumField(experiment, point, {});
  const length = Math.hypot(field.x, field.y, field.z);
  if (length < FIELD_EPSILON) return { stop: 'null' };
  const scale = sign / length;
  return { x: field.x * scale, y: field.y * scale, z: field.z * scale };
}

function advance(experiment, point, sign) {
  const shifted = (direction, amount) => ({
    x: point.x + direction.x * amount,
    y: point.y + direction.y * amount,
    z: point.z + direction.z * amount,
  });
  const a = directionAt(experiment, point, sign);
  if (a.stop) return a;
  const b = directionAt(experiment, shifted(a, STEP / 2), sign);
  if (b.stop) return b;
  const c = directionAt(experiment, shifted(b, STEP / 2), sign);
  if (c.stop) return c;
  const d = directionAt(experiment, shifted(c, STEP), sign);
  if (d.stop) return d;
  return {
    x: point.x + STEP * (a.x + 2 * b.x + 2 * c.x + d.x) / 6,
    y: point.y + STEP * (a.y + 2 * b.y + 2 * c.y + d.y) / 6,
    z: point.z + STEP * (a.z + 2 * b.z + 2 * c.z + d.z) / 6,
  };
}

function branch(experiment, seed, sign) {
  const points = [{ ...seed }];
  for (let i = 0; i < LIMIT; i++) {
    const next = advance(experiment, points[points.length - 1], sign);
    if (next.stop) return { points, stop: next.stop };
    if (Math.hypot(next.x, next.z) > MODEL.fieldRadius ||
        next.y < MODEL.plateTop + 0.02 || next.y > MODEL.fieldTop) {
      return { points, stop: 'boundary' };
    }
    points.push(next);
  }
  return { points, stop: 'limit' };
}

export function traceFieldLines(experiment) {
  const lines = [];
  function add(seed, separate) {
    if (separate && lines.some(path => path.some(point =>
      Math.hypot(point.x - seed.x, point.y - seed.y, point.z - seed.z) < 0.022))) return;
    const backward = branch(experiment, seed, -1), forward = branch(experiment, seed, 1);
    if (backward.stop === 'limit' || forward.stop === 'limit') return;
    const points = backward.points.reverse().concat(forward.points.slice(1));
    if (points.length >= 8) lines.push(points);
  }
  for (const point of COMPASSES) {
    add({ x: point.x, y: point.y + 0.04, z: point.z }, true);
  }
  for (const x of [-0.60, 0.60]) {
    for (const z of [-0.90, -0.45, 0.45, 0.90]) {
      add({ x, y: MODEL.needleY + 0.04, z }, true);
    }
  }
  for (const magnet of experiment.magnets) {
    for (const end of [-1, 1]) {
      add({
        x: magnet.x + end * (MODEL.halfLength + 0.035),
        y: MODEL.magnetY + 0.04, z: 0,
      }, false);
    }
    for (const azimuth of [-Math.PI / 2, 0, Math.PI / 2]) {
      const radii = azimuth === 0 ? [0.35, 0.70, 1.10] : [0.50, 1.00, 1.50];
      for (const radius of radii) {
        add({
          x: magnet.x,
          y: MODEL.magnetY + radius * Math.cos(azimuth),
          z: radius * Math.sin(azimuth),
        }, true);
      }
    }
  }
  return lines;
}

function needleStep(angle, velocity, field, dt) {
  const acceleration = (a, v) =>
    MODEL.torque * (field.z * Math.cos(a) - field.x * Math.sin(a)) - MODEL.damping * v;
  const a = velocity, av = acceleration(angle, velocity);
  const b = velocity + av * dt / 2, bv = acceleration(angle + a * dt / 2, b);
  const c = velocity + bv * dt / 2, cv = acceleration(angle + b * dt / 2, c);
  const d = velocity + cv * dt, dv = acceleration(angle + c * dt, d);
  return {
    angle: angle + dt * (a + 2 * b + 2 * c + d) / 6,
    velocity: velocity + dt * (av + 2 * bv + 2 * cv + dv) / 6,
  };
}

export function simulateNeedles(experiment) {
  const fields = COMPASSES.map(point => fieldAt(experiment, point));
  const steps = MODEL.duration * MODEL.sampleRate;
  const stride = COMPASSES.length * 2;
  const states = new Float64Array((steps + 1) * stride);
  for (let index = 0; index < COMPASSES.length; index++) {
    let angle = COMPASSES[index].initialAngle, velocity = 0;
    states[index * 2] = angle;
    for (let step = 1; step <= steps; step++) {
      ({ angle, velocity } = needleStep(angle, velocity, fields[index], 1 / MODEL.sampleRate));
      const offset = step * stride + index * 2;
      states[offset] = angle; states[offset + 1] = velocity;
    }
  }
  return { fields, states };
}

export function sampleNeedle(simulation, index, time) {
  if (!Number.isInteger(index) || index < 0 || index >= COMPASSES.length) {
    throw new RangeError('Compass index must be between 0 and 7');
  }
  if (!Number.isFinite(time) || time < 0 || time > MODEL.duration) {
    throw new RangeError(`Compass time must be between 0 and ${MODEL.duration}`);
  }
  const frame = Math.floor(time * MODEL.sampleRate);
  const offset = frame * COMPASSES.length * 2 + index * 2;
  const field = simulation.fields[index];
  const state = needleStep(simulation.states[offset], simulation.states[offset + 1],
    field, time - frame / MODEL.sampleRate);
  const horizontal = Math.hypot(field.x, field.z);
  return {
    ...state, field, horizontal,
    bearing: horizontal < FIELD_EPSILON ? null : Math.atan2(field.z, field.x),
    alignment: horizontal < FIELD_EPSILON
      ? null : (field.x * Math.cos(state.angle) + field.z * Math.sin(state.angle)) / horizontal,
  };
}
