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

/** Glass shell: clear in the middle, reflecting its surroundings towards the rim. No transmission pass, so it is cheap. */
function glassShell(color) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.04, transparent: true });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTint = { value: color };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uTint;')
      .replace('#include <opaque_fragment>', `
        float rim = pow(1.0 - saturate(dot(normal, geometryViewDir)), 2.5);
        outgoingLight += uTint * rim * 1.1;
        diffuseColor.a = saturate(0.10 + rim * 0.9 + dot(reflectedLight.directSpecular, vec3(0.3)));
        #include <opaque_fragment>`);
  };
  return new THREE.Mesh(new THREE.SphereGeometry(0.35, 48, 32), mat);
}

/** Slow plasma inside the glass. */
function plasma(color) {
  const uniforms = { uTint: { value: color }, uTime: { value: 0 }, uPower: { value: 1 } };
  const mat = new THREE.ShaderMaterial({
    uniforms, transparent: true, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec3 vN, vV; varying vec3 vP; void main() { vP = position; vN = normalMatrix * normal; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
    fragmentShader: /* glsl */`
      uniform vec3 uTint; uniform float uTime, uPower; varying vec3 vN, vV, vP;
      void main() {
        vec3 p = vP * 16.0;
        for (int i = 0; i < 3; i++) p += 0.7 * sin(p.yzx * 1.3 + uTime * vec3(0.7, 0.9, 0.6));
        float n = 0.5 + 0.5 * sin(p.x + p.y + p.z);
        float face = pow(max(dot(normalize(vN), normalize(vV)), 0.0), 1.6);
        vec3 c = mix(uTint, vec3(1.0), 0.65 * face * n);
        gl_FragColor = vec4(c * face * (0.55 + 1.5 * n * n) * uPower, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.29, 32, 24), mat);
  mesh.userData.uniforms = uniforms;
  return mesh;
}

/** Options (both off for camera mode): `glass` for the glass look, `light` to light the scene around the orb. */
export function createOrb(scene, camera, { glass = false, light = false } = {}) {
  const group = new THREE.Group();
  const color = new THREE.Color(0xffffff);

  const core = glass ? plasma(color) : new THREE.Mesh(
    new THREE.SphereGeometry(0.35, 32, 24),
    new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: 1.0 }));
  group.add(core);
  const shell = glass ? glassShell(color) : null;
  if (shell) group.add(shell);
  const lamp = light ? new THREE.PointLight(0xffffff, 1.6, 7, 2) : null;
  if (lamp) group.add(lamp);

  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: haloTexture(), color, blending: THREE.AdditiveBlending,
    transparent: true, opacity: 0.6, depthWrite: false }));
  const HALO = glass ? 0.28 : 0.6;
  halo.material.opacity = HALO;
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
  for (const m of [core.material, halo.material, ringMat, ...(shell ? [shell.material] : [])]) { m.depthTest = false; m.depthWrite = false; }
  core.renderOrder = 10; halo.renderOrder = 12;
  for (const r of rings) r.renderOrder = 11;
  if (shell) shell.renderOrder = 13;
  group.scale.setScalar(0.7);
  scene.add(group);

  const tmp = new THREE.Vector3(); // reused: no per-frame allocation
  const speeds = [[0.6, 0.2], [0.3, 0.7], [0.5, -0.4]];
  const FLASH = 0.6; // seconds
  let heard = 0, swell = 0, talking = false, shrug = 0; // glass orb only
  const lean = { x: 0, y: 0, toX: 0, toY: 0, warm: 0, toWarm: 0 };
  // The spark it throws at things you use.
  const spark = glass ? halo.clone() : null;
  let zap = null;
  if (spark) {
    spark.material = halo.material.clone();
    spark.material.opacity = 1; spark.material.depthTest = true;
    spark.scale.setScalar(0.5); spark.visible = false;
    scene.add(spark);
  }
  let listening = false, flashLeft = 0, dirty = false; // dirty: look differs from the resting one

  return {
    group,
    setOffset(x, y, z) { OFFSET.set(x, y, z); },
    setListening(on) { listening = !!on; },
    flash() { flashLeft = FLASH; },
    /** Loudness of the voice it hears, 0..1: the orb swells with it. */
    setVoice(v) { heard = v; },
    /** While it speaks, it pulses like a voice. */
    setTalking(on) { talking = on; },
    /** Looks towards the pointer (-1..1); `interested` when it is over something usable. */
    look(x, y, interested) { lean.toX = x; lean.toY = y; lean.toWarm = interested ? 1 : 0; },
    /** "Nothing there": a quick shake. */
    shrug() { shrug = 1; },
    /** Throws a spark to a point in the world, then calls `arrive`. */
    zap(to, arrive) {
      if (zap) zap.arrive();
      zap = { from: group.position.clone(), to: to.clone(), k: 0, arrive };
      flashLeft = FLASH * 0.7;
    },
    setColor(hex) {
      // Material constructors copy colours, so set each material's own Color (no allocation).
      if (glass) color.setHex(hex); // plasma and shell share this one
      else core.material.emissive.setHex(hex);
      if (lamp) lamp.color.setHex(hex);
      halo.material.color.setHex(hex);
      if (spark) spark.material.color.setHex(hex);
      ringMat.color.setHex(hex);
    },
    /** Reflections in the glass; the first call compiles, later ones only swap the texture. */
    setEnvironment(tex) {
      if (!shell) return;
      const first = !shell.material.envMap;
      shell.material.envMap = tex;
      if (first) shell.material.needsUpdate = true;
    },
    update(dt, t) {
      if (glass) {
        core.userData.uniforms.uTime.value = t;
        const voice = talking ? 0.35 + 0.35 * Math.sin(t * 17) * Math.sin(t * 6.1) + 0.2 * Math.sin(t * 29) : heard;
        const s = Math.min(1, dt * 12), slow = Math.min(1, dt * 4);
        swell += (voice - swell) * s;
        lean.x += (lean.toX - lean.x) * slow; lean.y += (lean.toY - lean.y) * slow; lean.warm += (lean.toWarm - lean.warm) * s;
        shrug = Math.max(0, shrug - dt * 2);
        group.scale.setScalar(0.7 * (1 + 0.35 * swell + 0.10 * lean.warm));
        if (lamp) lamp.intensity = 1.6 * (1 + 1.5 * swell + 0.8 * lean.warm + 3 * flashLeft / FLASH);
        if (zap) {
          zap.k = Math.min(1, zap.k + dt * 3.2);
          const k = zap.k * zap.k * (3 - 2 * zap.k);
          spark.visible = true;
          spark.position.lerpVectors(zap.from, zap.to, k);
          spark.position.y += Math.sin(Math.PI * k) * 0.35;
          spark.scale.setScalar(0.35 + 0.25 * Math.sin(k * 20) ** 2);
          if (zap.k === 1) { const done = zap.arrive; zap = null; spark.visible = false; done(); }
        }
      }
      tmp.copy(OFFSET);
      if (glass) {
        tmp.x += lean.x * 0.14 + Math.sin(t * 38) * 0.05 * shrug;
        tmp.y += lean.y * 0.10;
        tmp.z -= lean.warm * 0.12;
      }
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
        if (glass) core.userData.uniforms.uPower.value = 1 + 2 * k;
        else core.material.emissiveIntensity = 1 + 2 * k;
        halo.scale.setScalar(1.8 * (1 + 0.1 * pulse + 0.9 * k));
        halo.material.opacity = Math.min(1, HALO + 0.2 * pulse + 0.4 * k);
        dirty = listening || flashLeft > 0;
      }
    },
    hit(raycaster) {
      return raycaster.ray.distanceToPoint(group.position) < (glass ? 0.36 : HIT_RADIUS); // glass: other things are clickable around it
    },
  };
}
