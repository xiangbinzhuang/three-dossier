import * as THREE from 'three';
import { MODEL, TorusKnotCurve, sample } from './curve.js';

function tubeGeometry(curve) {
  const { tubularSegments, radialSegments, tubeRadius } = MODEL;
  const geometry = new THREE.TubeGeometry(curve, tubularSegments, tubeRadius, radialSegments, true);
  const stride = radialSegments + 1, edges = [];
  for (let column = 0; column < radialSegments; column += radialSegments / 4) {
    for (let i = 0; i < tubularSegments; i++) edges.push(i * stride + column, (i + 1) * stride + column);
  }
  for (let i = 0; i < tubularSegments; i += 16) {
    for (let j = 0; j < radialSegments; j++) edges.push(i * stride + j, i * stride + j + 1);
  }
  geometry.userData.xrayEdges = edges;
  return geometry;
}

export function createRig() {
  const root = new THREE.Group();
  root.name = 'torus-knot';
  const mat = {
    tube: new THREE.MeshStandardMaterial({ color: 0xbecbd4, metalness: 0.86, roughness: 0.20, envMapIntensity: 1.25 }),
    marker: new THREE.MeshStandardMaterial({ color: 0xff8248, metalness: 0.35, roughness: 0.25 }),
    surface: new THREE.MeshBasicMaterial({
      color: 0x7295ad, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false,
    }),
    major: new THREE.LineBasicMaterial({ color: 0xe6aa61, transparent: true, opacity: 0.72, depthWrite: false }),
    minor: new THREE.LineBasicMaterial({ color: 0x71d9e8, transparent: true, opacity: 0.85, depthWrite: false }),
  };
  let curve = new TorusKnotCurve();
  const tube = new THREE.Mesh(tubeGeometry(curve), mat.tube);
  tube.name = 'closed-metal-knot';
  tube.castShadow = true;
  root.add(tube);
  const marker = new THREE.Mesh(new THREE.SphereGeometry(MODEL.markerRadius, 32, 24), mat.marker);
  marker.name = 'moving-point-marker';
  marker.castShadow = true;
  marker.userData.preserveAppearance = true;
  marker.userData.framingIgnore = true;
  root.add(marker);

  const reference = new THREE.Group();
  reference.name = 'reference-torus';
  reference.userData.framingIgnore = true;
  root.add(reference);
  const surface = new THREE.Mesh(new THREE.TorusGeometry(MODEL.majorRadius, MODEL.minorRadius, 24, 96), mat.surface);
  surface.userData.preserveAppearance = true;
  reference.add(surface);
  const majorPoints = [], minorPoints = [], safetyPoints = [];
  for (let i = 0; i < 64; i++) {
    const angle = Math.PI * 2 * i / 64;
    majorPoints.push(new THREE.Vector3(MODEL.majorRadius * Math.cos(angle), MODEL.majorRadius * Math.sin(angle), 0));
    minorPoints.push(new THREE.Vector3(MODEL.minorRadius * Math.cos(angle), 0, MODEL.minorRadius * Math.sin(angle)));
    safetyPoints.push(MODEL.majorRadius * Math.cos(angle), MODEL.majorRadius * Math.sin(angle), 0);
  }
  const major = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(majorPoints), mat.major);
  const minor = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(minorPoints), mat.minor);
  reference.add(major, minor);

  const pathAnchor = new THREE.Object3D(), depthAnchor = new THREE.Object3D(), loopAnchor = new THREE.Object3D();
  root.add(pathAnchor, depthAnchor, loopAnchor);
  function setAnchors() {
    curve.getPointAt(0.22, pathAnchor.position);
    curve.getPoint(1 / (4 * curve.shape.q), depthAnchor.position);
    curve.getPointAt(0.65, loopAnchor.position);
  }
  setAnchors();

  function setCurve(next) {
    if (!(next instanceof TorusKnotCurve)) throw new TypeError('Expected a torus-knot curve');
    const geometry = tubeGeometry(next);
    const previous = tube.geometry;
    tube.geometry = geometry;
    curve = next;
    setAnchors();
    previous.dispose();
  }

  function setReference(visible) {
    if (typeof visible !== 'boolean') throw new TypeError('Reference visibility must be a boolean');
    reference.visible = visible;
  }

  function setFrame(state) {
    marker.position.copy(state.position);
    const angle = Math.PI * 2 * state.majorTurns + Math.PI / 2;
    minor.position.set(MODEL.majorRadius * Math.cos(angle), MODEL.majorRadius * Math.sin(angle), 0);
    minor.rotation.z = angle;
  }
  setReference(false);
  setFrame(sample(curve, 0));
  const extent = MODEL.majorRadius + MODEL.minorRadius + MODEL.markerRadius;
  return {
    root,
    bounds: { top: extent, bottom: -extent, halfW: extent },
    framingSafety: { points: safetyPoints, radius: MODEL.minorRadius + MODEL.markerRadius + 0.01 },
    parts: [],
    joints: [pathAnchor, marker, depthAnchor, loopAnchor],
    mat,
    body: {
      tube, marker, reference, surface, major, minor, setCurve, setFrame, setReference,
      get curve() { return curve; },
    },
  };
}
