import { test } from 'node:test';
import assert from 'node:assert/strict';
import product from '../src/products/aura-one/config.js';
import { createExplode } from '../src/kit/explode.js';

test('AURA ONE headband and earcups explode and return to their assembled positions', () => {
  const previous = globalThis.document;
  const gradient = { addColorStop() {} };
  const ctx = new Proxy({}, {
    get: (_, key) => {
      if (key === 'createRadialGradient' || key === 'createLinearGradient') return () => gradient;
      if (key === 'createImageData') return (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) });
      return () => {};
    },
  });
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  try {
    const rig = product.createRig();
    const parts = new Map(rig.parts.map(part => [part.name, part]));
    for (const callout of product.callouts) {
      for (const name of callout.anchor.names ?? (callout.anchor.name ? [callout.anchor.name] : [])) {
        assert.ok(parts.has(name), `missing callout part ${name}`);
      }
    }

    const explode = createExplode({
      product: rig, cfg: product.explode, framing: { exK: 0.68 }, orbit: { goal: {} },
    });
    explode.apply(1);
    assert.equal(parts.get('band_shell').g.position.y, 0.085);
    assert.equal(parts.get('band_pad').g.position.y, -0.072);
    assert.ok(parts.get('core_1').g.position.length() > 0);
    explode.apply(0);
    assert.ok(rig.parts.every(part => part.g.position.length() === 0));

    const animation = product.init({ product: rig });
    const texture = rig.mat.visor.emissiveMap;
    const version = texture.version;
    animation.tick(0.1, 0.1);
    assert.ok(texture.version > version);
    const pausedVersion = texture.version;
    const pausedIntensity = rig.mat.visor.emissiveIntensity;
    animation.tick(0.1, 0.1);
    assert.equal(texture.version, pausedVersion);
    animation.tick(0, 0.5);
    assert.ok(texture.version > pausedVersion);
    animation.tick(0, 0.1);
    assert.equal(rig.mat.visor.emissiveIntensity, pausedIntensity);
    animation.dispose();
  } finally {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  }
});
