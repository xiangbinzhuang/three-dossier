import * as THREE from 'three';

export function createCircuitInteraction({ canvas, camera, root, body, setParameters, act }) {
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const inverse = new THREE.Matrix4();
  const ray = new THREE.Ray();
  const hit = new THREE.Vector3();
  let active = null;

  function pick(event) {
    const rect = canvas.getBoundingClientRect();
    if (!(rect.width > 0 && rect.height > 0)) return null;
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1,
      1 - (event.clientY - rect.top) / rect.height * 2);
    camera.updateWorldMatrix(true, false);
    root.updateWorldMatrix(true, false);
    raycaster.setFromCamera(pointer, camera);
    ray.copy(raycaster.ray).applyMatrix4(inverse.copy(root.matrixWorld).invert());
    const names = ['main'];
    if (body.experiment.preset === 'parallel') names.push('branchA', 'branchB');
    if (body.experiment.preset === 'dimmer') names.push('slider');
    let nearest = null, distance = Infinity;
    for (const name of names) {
      if (!ray.intersectBox(body.targets[name], hit)) continue;
      const candidate = ray.origin.distanceToSquared(hit);
      if (candidate < distance) { nearest = name; distance = candidate; }
    }
    return nearest;
  }

  function screenAxis() {
    const rect = canvas.getBoundingClientRect();
    const project = point => {
      const p = point.clone().applyMatrix4(root.matrixWorld).project(camera);
      return new THREE.Vector2(p.x * rect.width / 2, -p.y * rect.height / 2);
    };
    return project(body.sliderEnd).sub(project(body.sliderStart));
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
        slider: body.experiment.slider, axis: name === 'slider' ? screenAxis() : null,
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
