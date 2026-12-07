import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createLook } from '../src/kit/look.js';
import config from '../src/products/klein/config.js';

import {
  A, SCALE, TAU, areaElement, createRig, normalAt, pathSample, surface,
} from '../src/products/klein/rig.js';

const rig = createRig();
const body = rig.body;
const near = (a, b, eps = 1e-12) => assert.ok(a.distanceTo(b) < eps, `${a.toArray()} != ${b.toArray()}`);

test('mirror glue identifies the duplicated u-seam and reverses its normal', () => {
  for (const u of [0, 0.37, 1.8, 4.9]) {
    for (const v of [0, 0.41, Math.PI / 2, Math.PI, 5.2]) {
      near(surface(u + TAU, TAU - v), surface(u, v), 1e-12);
      assert.ok(normalAt(u + TAU, TAU - v).dot(normalAt(u, v)) < -0.999999);
    }
  }
});

test('v is periodic with a continuous normal field', () => {
  for (const [u, v] of [[0.2, 0.7], [1.4, 2.8], [5.1, 4.2]]) {
    near(surface(u, v + TAU), surface(u, v), 1e-12);
    assert.ok(normalAt(u, v + TAU).dot(normalAt(u, v)) > 0.999999);
  }
});

test('the double curve is a circle of radius a with a constant crossing angle', () => {
  for (let i = 0; i < 32; i++) {
    const u = (TAU * i) / 32;
    const p0 = surface(u, 0);
    near(surface(u, Math.PI), p0);
    assert.ok(Math.abs(p0.length() - A * SCALE) < 1e-12);
    assert.ok(Math.abs(normalAt(u, 0).dot(normalAt(u, Math.PI)) - 0.6) < 1e-12);
  }
});

test('u = 0 is the Gerono lemniscate seam', () => {
  const c = Math.SQRT1_2;
  for (const v of [0.2, 1.1, 2.7, 5.4]) {
    const p = surface(0, v);
    assert.ok(Math.abs(p.x - (A + Math.sin(v)) * SCALE) < 1e-12);
    assert.ok(Math.abs(p.y - Math.sin(2 * v) * c * SCALE) < 1e-12);
    assert.ok(Math.abs(p.z - Math.sin(2 * v) * c * SCALE) < 1e-12);
  }
});

test('the immersion is regular and the mesh keeps the seam normals unwelded', () => {
  for (const [u, v] of [[0.2, 0.3], [1.6, 2.1], [3.8, 4.7], [5.7, 5.5]]) {
    assert.ok(areaElement(u, v) > 0.02);
  }

  const geometry = body.shell.geometry;
  const positions = geometry.attributes.position;
  const normals = geometry.attributes.normal;
  const row = 128;
  for (let j = 0; j < row; j += 13) {
    const mirrored = (row - j) % row;
    const start = new THREE.Vector3().fromBufferAttribute(positions, j);
    const end = new THREE.Vector3().fromBufferAttribute(positions, 192 * row + j);
    near(end, new THREE.Vector3().fromBufferAttribute(positions, mirrored), 2e-7);
    const n0 = new THREE.Vector3().fromBufferAttribute(normals, mirrored);
    const n1 = new THREE.Vector3().fromBufferAttribute(normals, 192 * row + j);
    assert.ok(n0.dot(n1) < -0.999);
    assert.ok(Number.isFinite(start.x));
  }
});

test('the rider closes on the double curve after one lap with its normal reversed', () => {
  const start = pathSample(0);
  const end = pathSample(1);
  near(new THREE.Vector3(start.x, start.y, start.z), new THREE.Vector3(end.x, end.y, end.z));
  assert.ok(Math.abs(start.radius - A * SCALE) < 1e-12);
  assert.ok(Math.abs(end.radius - A * SCALE) < 1e-12);
  assert.ok(start.nn > 0.999999);
  assert.ok(end.nn < -0.999999);
  assert.ok(Math.abs(body.arcAt(1) - 2 * Math.PI * A * SCALE) < 1e-12);
});

test('glass contract and action visibility', () => {
  const material = rig.mat.glass;
  assert.equal(material.side, THREE.DoubleSide);
  assert.equal(material.transparent, true);
  assert.equal(material.depthWrite, false);
  assert.ok(material.opacity > 0.3 && material.opacity < 0.5);
  assert.equal(material.transmission, 0);
  assert.ok(material.clearcoat > 0.5);

  body.setAction('full');
  assert.equal(body.crossing.visible, false);
  assert.equal(body.seam.visible, false);
  body.setAction('seam');
  assert.equal(body.seam.visible, true);
  body.setAction('double');
  assert.equal(body.crossing.visible, true);
  assert.equal(body.bead.visible, true);
});

test('clay displays both sides of the Klein surface and restores its glass', () => {
  const product = createRig();
  const glass = product.body.shell.material;
  const look = createLook({ root: product.root, opts: config.look });
  look.setMode('clay');
  assert.equal(product.body.shell.material.side, THREE.DoubleSide);
  look.setMode('shaded');
  assert.equal(product.body.shell.material, glass);
});

test('bounds cover the surface and exclude the moving rider', () => {
  const { bounds } = rig;
  const positions = body.shell.geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(positions, i);
    assert.ok(p.y <= bounds.top + 1e-7);
    assert.ok(p.y >= bounds.bottom - 1e-7);
    assert.ok(Math.max(Math.abs(p.x), Math.abs(p.z)) <= bounds.halfW + 1e-7);
  }
  assert.ok(bounds.halfW > 0.5 && bounds.halfW < 0.7);
  assert.ok(bounds.top - bounds.bottom > 0.8);
});
