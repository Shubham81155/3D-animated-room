import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const hasPython = spawnSync('python', ['--version']).status === 0;

test('serve.py accepts a burst of connections (the page requests many files at once)', { skip: !hasPython }, () => {
  const code = `
import serve, socket
s = serve.Server(("127.0.0.1", 0), serve.Handler)  # listening, nobody accepting yet
socks = []
for i in range(60):
    c = socket.socket(); c.settimeout(3); c.connect(s.server_address); socks.append(c)
print("ok")`;
  const r = spawnSync('python', ['-c', code], { encoding: 'utf8', timeout: 20000 });
  assert.equal(r.stdout.trim(), 'ok', r.stderr.trim().split('\n').pop());
});
