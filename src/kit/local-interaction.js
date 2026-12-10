import * as THREE from 'three';

export function createLocalInteraction({ canvas, camera, root }) {
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const inverse = new THREE.Matrix4();
  const ray = new THREE.Ray();
  const hit = new THREE.Vector3();

  function pick(event, targets) {
    const rect = canvas.getBoundingClientRect();
    if (!(rect.width > 0 && rect.height > 0)) return null;
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1,
      1 - (event.clientY - rect.top) / rect.height * 2);
    camera.updateWorldMatrix(true, false);
    root.updateWorldMatrix(true, false);
    raycaster.setFromCamera(pointer, camera);
    ray.copy(raycaster.ray).applyMatrix4(inverse.copy(root.matrixWorld).invert());
    let nearest = null, distance = Infinity;
    for (const [name, box] of targets) {
      if (!ray.intersectBox(box, hit)) continue;
      const candidate = ray.origin.distanceToSquared(hit);
      if (candidate < distance) { nearest = name; distance = candidate; }
    }
    return nearest;
  }

  function screenAxis(start, end) {
    const rect = canvas.getBoundingClientRect();
    const project = point => {
      const p = point.clone().applyMatrix4(root.matrixWorld).project(camera);
      return new THREE.Vector2(p.x * rect.width / 2, -p.y * rect.height / 2);
    };
    return project(end).sub(project(start));
  }

  return { pick, screenAxis };
}
