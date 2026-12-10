export const MODEL = Object.freeze({
  length: 0.8,
  width: 0.5,
  barrierX: -0.08,
  slitWidth: 0.025,
  speed: 0.2,
  minWavelength: 0.055,
  maxWavelength: 0.16,
  minSeparation: 0.08,
  maxSeparation: 0.32,
  cycles: 20,
});

export const DEFAULTS = Object.freeze({ wavelength: 0.1, separation: 0.18 });

export function createExperiment({ wavelength = DEFAULTS.wavelength, separation = DEFAULTS.separation } = {}) {
  if (!Number.isFinite(wavelength) || wavelength < MODEL.minWavelength || wavelength > MODEL.maxWavelength) {
    throw new RangeError('Wavelength is outside the wave-tank range');
  }
  if (!Number.isFinite(separation) || separation < MODEL.minSeparation || separation > MODEL.maxSeparation) {
    throw new RangeError('Slit separation is outside the wave-tank range');
  }
  return { wavelength, separation };
}

export function wavePeriod(experiment) {
  return experiment.wavelength / MODEL.speed;
}

// x is measured downstream from the barrier; z is measured across the tank.
export function waveCoefficients(experiment, x, z, target = {}) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) throw new RangeError('Wave coordinates must be finite');
  const k = 2 * Math.PI / experiment.wavelength;
  if (x < 0) {
    target.cos = Math.cos(k * x);
    target.sin = Math.sin(k * x);
  } else {
    const halfGap = experiment.separation / 2;
    const r1 = Math.hypot(x, z - halfGap);
    const r2 = Math.hypot(x, z + halfGap);
    target.cos = (Math.cos(k * r1) + Math.cos(k * r2)) / 2;
    target.sin = (Math.sin(k * r1) + Math.sin(k * r2)) / 2;
  }
  return target;
}

export function waveHeight(experiment, x, z, time) {
  if (!Number.isFinite(time)) throw new RangeError('Wave time must be finite');
  const { cos, sin } = waveCoefficients(experiment, x, z);
  const phase = 2 * Math.PI * time / wavePeriod(experiment);
  return cos * Math.cos(phase) + sin * Math.sin(phase);
}

export function nodePairCount(experiment) {
  let count = 0;
  while ((count + 0.5) * experiment.wavelength < experiment.separation) count++;
  return count;
}

// Positive-z branch of a finite nodal hyperbola, or null when it does not exist.
export function nodeZ(experiment, order, x) {
  if (!Number.isInteger(order) || order < 0 || !Number.isFinite(x) || x < 0) {
    throw new RangeError('Invalid nodal-line coordinate');
  }
  const a = (order + 0.5) * experiment.wavelength / 2;
  const c = experiment.separation / 2;
  if (a >= c) return null;
  const b = Math.sqrt(c * c - a * a);
  return a * Math.sqrt(1 + x * x / (b * b));
}
