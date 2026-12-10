import * as THREE from 'three';
import { createLocalInteraction } from '../../kit/local-interaction.js';

export function createCircuitInteraction({ canvas, camera, root, body, setParameters, act }) {
  const local = createLocalInteraction({ canvas, camera, root });
  let active = null;

  function pick(event) {
    const names = ['main'];
    if (body.experiment.preset === 'parallel') names.push('branchA', 'branchB');
    if (body.experiment.preset === 'dimmer') names.push('slider');
    return local.pick(event, names.map(name => [name, body.targets[name]]));
  }

  function move(event) {
    if (!active) return;
    const dx = event.clientX - active.x, dy = event.clientY - active.y;
    if (dx * dx + dy * dy > 144) active.moved = true;
    if (active.name !== 'slider' || body.experiment.preset !== 'dimmer') return;
    const lengthSq = active.axis.lengthSq();
    if (lengthSq < 1) return;
    const slider = THREE.MathUtils.clamp(active.slider + (dx * active.axis.x + dy * active.axis.y) / lengthSq, 0, 1);
    setParameters({ slider });
  }

  return {
    start(event) {
      if (event.button !== 0) return false;
      const name = pick(event);
      if (!name) return false;
      active = {
        name, x: event.clientX, y: event.clientY, moved: false,
        slider: body.experiment.slider,
        axis: name === 'slider' ? local.screenAxis(body.sliderStart, body.sliderEnd) : null,
      };
      return true;
    },
    move,
    end(event, cancelled) {
      if (!active) return;
      if (!cancelled) {
        move(event);
        if (!active.moved && active.name !== 'slider' &&
            (active.name === 'main' || body.experiment.preset === 'parallel')) act(active.name);
      }
      active = null;
    },
    hover(event) {
      const name = pick(event);
      return name === 'slider' ? 'ew-resize' : name ? 'pointer' : '';
    },
  };
}
