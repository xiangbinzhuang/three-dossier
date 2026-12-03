import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createExplode } from '../src/kit/explode.js';

test('拆解复位后同步按钮状态，并可再次拆解', () => {
  let active = false;
  const states = [];
  const explode = createExplode({
    product: { parts: [], tilt: 0 },
    framing: { exK: 1, baseTY: 0, fitDist: () => 10 },
    orbit: { goal: {}, view: { yaw: 0 }, setTween() {} },
    getSpinA: () => 0,
    onState: (on) => { active = on; states.push(on); },
  });
  const click = () => explode.set(!active);

  click();
  assert.equal(explode.target, 1);
  click();
  assert.equal(explode.target, 0);
  assert.equal(active, false);
  click();
  assert.equal(explode.target, 1);
  assert.deepEqual(states, [true, false, true]);
});
