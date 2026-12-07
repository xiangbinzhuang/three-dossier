import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createLook } from '../src/kit/look.js';

import {
  POLE_RADIUS, RIM_LENGTH, SCALE, TAU, areaElement, createRig, normalAt, surface,
} from '../src/products/boy-surface/rig.js';

const rig = createRig();
const body = rig.body;
const near = (a, b, eps = 1e-11) => assert.ok(a.distanceTo(b) < eps, `${a.toArray()} != ${b.toArray()}`);

test('Bryant–Kusner map has a finite projective center and a three-preimage triple point', () => {
  near(surface(0, 0), new THREE.Vector3(0, -2 * SCALE, 0));
  for (const v of [0, TAU / 3, 2 * TAU / 3]) {
    near(surface(POLE_RADIUS, v), new THREE.Vector3(), 1e-10);
  }
});

test('antipodal rim points coincide and their analytic normals reverse', () => {
  for (const v of [0, 0.37, 1.4, 2.8, 5.2]) {
    near(surface(1, v), surface(1, v + Math.PI), 1e-12);
    assert.ok(normalAt(1, v).dot(normalAt(1, v + Math.PI)) < -0.999999);
  }
});

test('the immersion has three-fold rotational symmetry', () => {
  const angle = TAU / 3;
  for (const [r, v] of [[0.2, 0.4], [0.55, 1.7], [0.9, 5.1]]) {
    const p = surface(r, v);
    const rotated = new THREE.Vector3(
      Math.cos(angle) * p.x + Math.sin(angle) * p.z,
      p.y,
      -Math.sin(angle) * p.x + Math.cos(angle) * p.z,
    );
    near(surface(r, v + angle), rotated, 2e-11);
  }
});

test('analytic normals agree with parameter tangents and stay regular', () => {
  for (const [r, v] of [[0.18, 0.5], [0.42, 1.1], [0.62, 2.4], [0.91, 4.7]]) {
    assert.ok(areaElement(r, v) > 0.005);
    const h = 1e-6;
    const dr = surface(r + h, v).sub(surface(r - h, v)).divideScalar(2 * h);
    const dv = surface(r, v + h).sub(surface(r, v - h)).divideScalar(2 * h);
    const n = dr.cross(dv).normalize();
    assert.ok(n.dot(normalAt(r, v)) > 0.99999);
  }
  assert.ok(Math.abs(normalAt(0, 0).length() - 1) < 1e-12);
});

test('the refined polar mesh samples the triple points and keeps antipodal rim vertices unwelded', () => {
  const geometry = body.film.geometry;
  const position = geometry.attributes.position;
  const normal = geometry.attributes.normal;
  const uv = geometry.attributes.uv;
  const indices = geometry.index.array;
  const positions = position.array;
  const triplePoints = [];
  let longestEdge = 0;
  const rimVertices = [];

  for (let i = 0; i < position.count; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    if (x * x + y * y + z * z < 1e-14) triplePoints.push(i);
    if (uv.getX(i) === 1) rimVertices.push(i);
  }

  for (let i = 0; i < indices.length; i += 3) {
    const triangle = [indices[i], indices[i + 1], indices[i + 2]];
    for (let edge = 0; edge < 3; edge++) {
      const a = triangle[edge] * 3;
      const b = triangle[(edge + 1) % 3] * 3;
      longestEdge = Math.max(longestEdge, Math.hypot(
        positions[a] - positions[b],
        positions[a + 1] - positions[b + 1],
        positions[a + 2] - positions[b + 2],
      ));
    }
  }

  assert.equal(triplePoints.length, 3);
  assert.ok(longestEdge < 0.02, `longest mesh edge was ${longestEdge}`);
  assert.ok(rimVertices.length > 0 && rimVertices.length % 2 === 0);
  const halfRim = rimVertices.length / 2;
  for (let j = 0; j < halfRim; j++) {
    const a = rimVertices[j];
    const b = rimVertices[j + halfRim];
    near(
      new THREE.Vector3().fromBufferAttribute(position, a),
      new THREE.Vector3().fromBufferAttribute(position, b),
      2e-7,
    );
    assert.ok(
      new THREE.Vector3().fromBufferAttribute(normal, a)
        .dot(new THREE.Vector3().fromBufferAttribute(normal, b)) < -0.999,
    );
  }
});

test('a rider closes after a half-lap on the double rim with its normal flipped', () => {
  const start = body.rimSample(0);
  const end = body.rimSample(1);
  near(start.p, end.p, 1e-11);
  assert.ok(start.nn > 0.999999);
  assert.ok(end.nn < -0.999999);
  assert.ok(body.rimLength > 2.2 && body.rimLength < 2.4);
  assert.ok(Math.abs(body.arcAt(1) - RIM_LENGTH) < 1e-12);
});

test('surface shading patch is explicit and fails loudly if the shader chunk changes', () => {
  const material = rig.mat.surface;
  assert.equal(material.side, THREE.DoubleSide);
  assert.equal(material.customProgramCacheKey(), 'boy-surface-absolute-dotnl-v1');

  const shader = { fragmentShader: 'void main() { #include <lights_physical_pars_fragment> }' };
  material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /saturate\( abs\( dot\( geometryNormal, directLight\.direction \) \) \)/);
  assert.throws(
    () => material.onBeforeCompile({ fragmentShader: 'void main() {}' }),
    /lights_physical_pars_fragment was not found/,
  );
});

test('switching display modes restores the translucent surface', () => {
  const look = createLook({ root: rig.root });
  const glass = body.film.material;
  assert.ok(glass.isMeshPhysicalMaterial && glass.transparent && !glass.depthWrite);
  look.setMode('clay');
  assert.equal(body.film.material, look.CLAY);
  look.setMode('shaded');
  assert.equal(body.film.material, glass);
});

test('bounds cover the film, and the rim/mesh actions toggle only their overlays', () => {
  const positions = body.film.geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(positions, i);
    assert.ok(p.y <= rig.bounds.top + 1e-7);
    assert.ok(p.y >= rig.bounds.bottom - 1e-7);
    assert.ok(Math.max(Math.abs(p.x), Math.abs(p.z)) <= rig.bounds.halfW + 1e-7);
  }
  assert.ok(rig.bounds.halfW > 0.4 && rig.bounds.halfW < 0.55);
  assert.ok(rig.bounds.top - rig.bounds.bottom > 0.75);

  body.setAction('film');
  assert.equal(body.rim.visible, false);
  assert.equal(body.net.visible, false);
  body.setAction('net');
  assert.equal(body.rim.visible, true);
  assert.equal(body.net.visible, true);
  body.setAction('double');
  assert.equal(body.bead.visible, true);
  assert.equal(body.trail.visible, true);
});
