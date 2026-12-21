// Pure player movement logic (no three import, runs under node).

// Half-extents of the walkable area. Rooms: inner walls are at +/-6.5. Ocean voxels span +/-24.75.
export const BOUNDS = {
  minecraft: { x: 6.3, z: 6.3 },
  medieval: { x: 6.3, z: 6.3 },
  cyberpunk: { x: 6.3, z: 6.3 },
  ocean: { x: 24, z: 24 },
};

export function clampToBounds(state, bounds) {
  state.x = Math.max(-bounds.x, Math.min(bounds.x, state.x));
  state.z = Math.max(-bounds.z, Math.min(bounds.z, state.z));
}

/** input.fx = strafe right, input.fz = forward, each in [-1, 1]. Mutates state.x/z. */
export function stepPlayer(state, input, dt, speed, bounds) {
  let fx = input.fx, fz = input.fz;
  const len = Math.hypot(fx, fz);
  if (len > 1) { fx /= len; fz /= len; }
  const s = Math.sin(state.yaw), c = Math.cos(state.yaw);
  // forward = (-sin, -cos), right = (cos, -sin)
  state.x += (-s * fz + c * fx) * speed * dt;
  state.z += (-c * fz - s * fx) * speed * dt;
  clampToBounds(state, bounds);
}
