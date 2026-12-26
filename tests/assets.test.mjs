import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { WORLDS } from '../src/worlds/registry.js';

const BUDGET = { triangles: 60000, draws: 60, bytes: 5 * 1024 * 1024 };
const at = (p) => new URL('../' + p, import.meta.url);

function glbJson(path) {
  const b = readFileSync(at(path));
  assert.equal(b.toString('latin1', 0, 4), 'glTF');
  return JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12)));
}

for (const [name, w] of Object.entries(WORLDS)) {
  test(`${name}: files stay within the light-weight budget`, () => {
    const g = glbJson(w.glb);
    let triangles = 0, draws = 0;
    for (const n of g.nodes) {
      if (n.mesh === undefined) continue;
      for (const p of g.meshes[n.mesh].primitives) { triangles += g.accessors[p.indices].count / 3; draws++; }
    }
    const bytes = statSync(at(w.glb)).size + statSync(at(w.lightmap)).size;
    console.log(`${name}: ${triangles} triangles, ${draws} draws, ${(bytes / 1048576).toFixed(2)} MB`);
    assert.ok(triangles <= BUDGET.triangles, `${triangles} triangles`);
    assert.ok(draws <= BUDGET.draws, `${draws} draw calls`);
    assert.ok(bytes <= BUDGET.bytes, `${bytes} bytes`);
    assert.ok(g.scenes[0].extras.lightScale > 0, 'lightScale is exported');
  });
}
