import * as THREE from 'three';

export function createGlassMaterial(options = {}) {
  return new THREE.MeshPhysicalMaterial({
    color: 0xbcdde6,
    roughness: 0.075,
    metalness: 0.0,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
    side: THREE.DoubleSide,
    envMapIntensity: 1.3,
    clearcoat: 1.0,
    clearcoatRoughness: 0.035,
    specularIntensity: 1.0,
    ior: 1.48,
    ...options,
  });
}
