import * as THREE from 'three';

// Closed outline (x, y), feet at y=0, ~3.3 tall: cat-ear head, arms, swishing tail.
const OUTLINE = [
  [-0.42, 0], [-0.08, 0], [-0.05, 1.1], [0.05, 1.1], [0.08, 0], [0.42, 0],
  [0.3, 1.2], [0.4, 1.45], [0.75, 1.35], [1.1, 1.05], [1.3, 0.65], [1.22, 0.3],
  [1.06, 0.5], [1.1, 0.85], [0.8, 1.12], [0.48, 1.7],
  [0.55, 2.45], [0.3, 2.6], [0.32, 2.75], [0.42, 3.3], [0.15, 3.1],
  [-0.15, 3.1], [-0.42, 3.3], [-0.32, 2.75], [-0.3, 2.6], [-0.55, 2.45],
  [-0.8, 2.2], [-0.85, 1.6], [-0.7, 1.55], [-0.62, 2.1], [-0.45, 1.7],
  [-0.38, 1.5], [-0.3, 1.2],
];

const BASE_Y = -2.5;

export function createSilhouette(scene) {
  const group = new THREE.Group();
  group.position.set(0, BASE_Y, -6);
  group.scale.setScalar(1.25);
  group.visible = false;

  const pts = OUTLINE.map(([x, y]) => new THREE.Vector3(x, y, 0));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal');
  const tube = new THREE.Mesh(
    new THREE.TubeGeometry(curve, 480, 0.075, 6, true),
    new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, depthTest: true }));
  group.add(tube);
  const fill = new THREE.Mesh(
    new THREE.ShapeGeometry(new THREE.Shape(curve.getPoints(240).map((p) => new THREE.Vector2(p.x, p.y)))),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.9, toneMapped: false }));
  fill.position.z = -0.02;
  group.add(fill);
  scene.add(group);

  const base = new THREE.Color(0xff2bd6);
  const mat = tube.material;
  let shown = false, joy = 0;

  function applyColor(k) { mat.color.copy(base).multiplyScalar(k); } // k > 1 => HDR, feeds bloom

  return {
    group,
    /** The cat is pleased: a hop, a spin and brighter neon. */
    play() { joy = 1; },
    show(visible, color) {
      shown = visible;
      group.visible = visible;
      if (color !== undefined) base.setHex(color);
      if (visible) applyColor(3.0);
    },
    update(dt, t) {
      if (!shown) return;
      // steady glow + fast shimmer + occasional hard dropout
      let k = 3.0 + Math.sin(t * 17) * 0.3 + Math.sin(t * 5.3) * 0.2;
      if (Math.sin(t * 2.9) * Math.sin(t * 11.7) > 0.93) k *= 0.3;
      joy = Math.max(0, joy - dt * 0.8);
      applyColor(k * (1 + 0.2 * joy));
      group.position.y = BASE_Y + Math.sin(t * 0.8) * 0.04 + Math.abs(Math.sin(joy * Math.PI * 2)) * 0.45;
      group.rotation.y = (1 - Math.cos(Math.min(1, (1 - joy) * 1.4) * Math.PI)) * Math.PI * (joy > 0 ? 1 : 0);
      group.rotation.z = Math.sin(t * 1.1) * 0.02;
    },
  };
}
