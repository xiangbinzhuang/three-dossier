import * as THREE from 'three';
import { createLocalInteraction } from '../../kit/local-interaction.js';
import { MODEL } from './physics.js';

export function createWaveInteraction({ canvas, camera, root, body, setParameters }) {
  const local = createLocalInteraction({ canvas, camera, root });
  let active = null;
  const pick = event => local.pick(event, Object.entries(body.targets));

  function move(event) {
    if (!active) return;
    const dx = event.clientX - active.x, dy = event.clientY - active.y;
    const lengthSq = active.axis.lengthSq();
    if (lengthSq < 1) return;
    const fraction = THREE.MathUtils.clamp(active.fraction +
      (dx * active.axis.x + dy * active.axis.y) / lengthSq, 0, 1);
    setParameters({ separation: MODEL.minSeparation + fraction * (MODEL.maxSeparation - MODEL.minSeparation) });
  }

  return {
    start(event) {
      if (event.button !== 0) return false;
      const name = pick(event);
      if (!name) return false;
      const { start, end } = body.handleAxes[name];
      active = {
        x: event.clientX, y: event.clientY,
        fraction: (body.experiment.separation - MODEL.minSeparation) / (MODEL.maxSeparation - MODEL.minSeparation),
        axis: local.screenAxis(start, end),
      };
      return true;
    },
    move,
    end(event, cancelled) {
      if (!active) return;
      if (!cancelled) move(event);
      active = null;
    },
    hover(event) { return pick(event) ? 'grab' : ''; },
  };
}
