export const MODEL = Object.freeze({
  length: 2.2,
  gravity: 9.81,
  radius: 0.13,
  amplitude: 2.2 * Math.sin(8 * Math.PI / 180),
  siderealDay: 86164.0905,
  duration: 48,
  sampleRate: 60,
  maxGain: 3600,
});

export const DEFAULT_LATITUDE = 48;
export const DEFAULT_GAIN = 2400;

export function precessionRate(latitude) {
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    throw new RangeError('Latitude must be between -90 and 90 degrees');
  }
  return 2 * Math.PI / MODEL.siderealDay * Math.sin(latitude * Math.PI / 180);
}

export function simulate(latitude = DEFAULT_LATITUDE, gain = DEFAULT_GAIN) {
  const rate = precessionRate(latitude);
  if (!Number.isFinite(gain) || gain < 1 || gain > MODEL.maxGain) {
    throw new RangeError(`Precession gain must be between 1 and ${MODEL.maxGain}`);
  }
  const beta = rate * gain;
  return {
    latitude, gain, rate, beta,
    period: rate === 0 ? Infinity : 2 * Math.PI / Math.abs(rate),
    frequency: Math.sqrt(MODEL.gravity / MODEL.length + beta * beta),
  };
}

export function sample(experiment, time, out = {}) {
  if (!Number.isFinite(time) || time < 0) {
    throw new RangeError('Sample time must be a non-negative finite number');
  }
  const { beta, frequency } = experiment;
  const bearing = beta * time;
  const swing = frequency * time;
  const c = Math.cos(swing);
  const s = Math.sin(swing);
  const cos = Math.cos(bearing);
  const sin = Math.sin(bearing);
  const minor = beta / frequency * s;
  // Exact linear Coriolis solution, released from rest at the northern extremum.
  // Gain amplifies the rotation term, not the entire physical clock.
  out.east = MODEL.amplitude * (c * sin - minor * cos);
  out.north = MODEL.amplitude * (c * cos + minor * sin);
  const velocity = -MODEL.amplitude * MODEL.gravity / MODEL.length / frequency * s;
  out.eastVelocity = velocity * sin;
  out.northVelocity = velocity * cos;
  out.bearing = bearing;
  out.rotationTime = time * experiment.gain;
  return out;
}
