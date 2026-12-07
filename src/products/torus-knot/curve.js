import * as THREE from 'three';

export const MODEL = Object.freeze({
  majorRadius: 0.90,
  minorRadius: 0.36,
  tubeRadius: 0.055,
  markerRadius: 0.088,
  duration: 24,
  tubularSegments: 384,
  radialSegments: 32,
});

export const SHAPES = Object.freeze({
  trefoil: Object.freeze({ id: 'trefoil', name: 'TREFOIL', p: 2, q: 3 }),
  cinquefoil: Object.freeze({ id: 'cinquefoil', name: 'CINQUEFOIL', p: 2, q: 5 }),
  'three-four': Object.freeze({ id: 'three-four', name: '3:4 TORUS KNOT', p: 3, q: 4 }),
});
const TAU = Math.PI * 2;

export class TorusKnotCurve extends THREE.Curve {
  constructor(shape = 'trefoil') {
    super();
    if (typeof shape !== 'string' || !Object.prototype.hasOwnProperty.call(SHAPES, shape)) {
      throw new RangeError(`Unknown torus knot: ${String(shape)}`);
    }
    this.shape = SHAPES[shape];
    this.arcLengthDivisions = 4096;
  }

  getPoint(t, target = new THREE.Vector3()) {
    const { p, q } = this.shape;
    const major = TAU * p * t + Math.PI / 2;
    const minor = TAU * q * t;
    const radius = MODEL.majorRadius + MODEL.minorRadius * Math.cos(minor);
    return target.set(radius * Math.cos(major), radius * Math.sin(major), MODEL.minorRadius * Math.sin(minor));
  }

  getTangent(t, target = new THREE.Vector3()) {
    const { p, q } = this.shape;
    const major = TAU * p * t + Math.PI / 2;
    const minor = TAU * q * t;
    const radius = MODEL.majorRadius + MODEL.minorRadius * Math.cos(minor);
    const radial = -MODEL.minorRadius * q * Math.sin(minor);
    return target.set(
      radial * Math.cos(major) - p * radius * Math.sin(major),
      radial * Math.sin(major) + p * radius * Math.cos(major),
      MODEL.minorRadius * q * Math.cos(minor),
    ).normalize();
  }

  get crossings() {
    const { p, q } = this.shape;
    return Math.min(p * (q - 1), q * (p - 1));
  }
}

export function sample(curve, time, out = { position: new THREE.Vector3() }) {
  if (!(curve instanceof TorusKnotCurve)) throw new TypeError('Expected a torus-knot curve');
  if (!Number.isFinite(time) || time < 0 || time > MODEL.duration) {
    throw new RangeError('Time is outside the torus-knot loop');
  }
  out.phase = time / MODEL.duration;
  out.parameter = curve.getUtoTmapping(out.phase);
  out.majorTurns = curve.shape.p * out.parameter;
  out.minorTurns = curve.shape.q * out.parameter;
  curve.getPoint(out.parameter, out.position);
  return out;
}
