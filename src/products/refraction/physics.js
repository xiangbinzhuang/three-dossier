export const DEFAULT_ANGLE = 35;
export const DEFAULT_INDEX = 1.5;
export const MIN_INDEX = 1.1;
export const MAX_INDEX = 1.8;
export const MAX_ANGLE = 80;

const DEGREES = 180 / Math.PI;

export function solveOptics(angle = DEFAULT_ANGLE, index = DEFAULT_INDEX) {
  if (!Number.isFinite(angle) || angle < 0 || angle > MAX_ANGLE) {
    throw new RangeError(`Incident angle must be between 0 and ${MAX_ANGLE} degrees`);
  }
  if (!Number.isFinite(index) || index < MIN_INDEX || index > MAX_INDEX) {
    throw new RangeError(`Refractive index must be between ${MIN_INDEX} and ${MAX_INDEX}`);
  }

  const incident = angle / DEGREES;
  const criticalAngle = Math.asin(1 / index) * DEGREES;
  const transmittedSine = index * Math.sin(incident);
  // Roundoff at the critical angle must not create a spurious total-reflection state.
  const totalInternalReflection = transmittedSine > 1 + 8 * Number.EPSILON;
  if (totalInternalReflection) {
    return {
      angle, index, criticalAngle, totalInternalReflection,
      refractedAngle: null, reflectance: 1, transmittance: 0,
    };
  }

  const refracted = Math.asin(Math.min(1, transmittedSine));
  const incidentCosine = Math.cos(incident);
  const transmittedCosine = Math.cos(refracted);
  const rs = (index * incidentCosine - transmittedCosine)
    / (index * incidentCosine + transmittedCosine);
  const rp = (incidentCosine - index * transmittedCosine)
    / (incidentCosine + index * transmittedCosine);
  const reflectance = (rs * rs + rp * rp) / 2;
  return {
    angle, index, criticalAngle, totalInternalReflection,
    refractedAngle: refracted * DEGREES,
    reflectance,
    transmittance: 1 - reflectance,
  };
}
