import * as THREE from 'three';

const OFFSET = new THREE.Vector3(0.75, -0.35, -2.2); // camera-space: right, down a little, in front
const HIT_RADIUS = 0.9; // generous vs. visual radius 0.35

function haloTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.3, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export function createOrb(scene, camera) {
  const group = new THREE.Group();
  const color = new THREE.Color(0xffffff);

  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.35, 32, 24),
    new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: 1.0 }));
  group.add(core);

  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: haloTexture(), color, blending: THREE.AdditiveBlending,
    transparent: true, opacity: 0.6, depthWrite: false }));
  halo.scale.setScalar(1.8);
  group.add(halo);

  const ringMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6 });
  const rings = [0.55, 0.7, 0.85].map((r, i) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 8, 64), ringMat);
    ring.rotation.set(i * 1.0, i * 0.6, 0);
    group.add(ring);
    return ring;
  });

  // Always draw on top so scene geometry never clips it.
  for (const m of [core.material, halo.material, ringMat]) { m.depthTest = false; m.depthWrite = false; }
  core.renderOrder = 10; halo.renderOrder = 12;
  for (const r of rings) r.renderOrder = 11;
  group.scale.setScalar(0.7);
  scene.add(group);

  const tmp = new THREE.Vector3(); // reused: no per-frame allocation
  const speeds = [[0.6, 0.2], [0.3, 0.7], [0.5, -0.4]];
  const FLASH = 0.6; // seconds
  let listening = false, flashLeft = 0, dirty = false; // dirty: look differs from the resting one

  return {
    group,
    setOffset(x, y, z) { OFFSET.set(x, y, z); },
    setListening(on) { listening = !!on; },
    flash() { flashLeft = FLASH; },
    setColor(hex) {
      // Material constructors copy colours, so set each material's own Color (no allocation).
      core.material.emissive.setHex(hex);
      halo.material.color.setHex(hex);
      ringMat.color.setHex(hex);
    },
    update(dt, t) {
      tmp.copy(OFFSET);
      tmp.y += Math.sin(t * 1.4) * 0.08;
      tmp.applyQuaternion(camera.quaternion).add(camera.position);
      group.position.copy(tmp);
      for (let i = 0; i < rings.length; i++) {
        rings[i].rotation.x += speeds[i][0] * dt;
        rings[i].rotation.y += speeds[i][1] * dt;
      }
      if (listening || flashLeft > 0 || dirty) {
        flashLeft = Math.max(0, flashLeft - dt);
        const k = flashLeft / FLASH, pulse = listening ? Math.sin(t * 4) : 0;
        core.material.emissiveIntensity = 1 + 2 * k;
        halo.scale.setScalar(1.8 * (1 + 0.1 * pulse + 0.9 * k));
        halo.material.opacity = Math.min(1, 0.6 + 0.2 * pulse + 0.4 * k);
        dirty = listening || flashLeft > 0;
      }
    },
    hit(raycaster) {
      return raycaster.ray.distanceToPoint(group.position) < HIT_RADIUS;
    },
  };
}
