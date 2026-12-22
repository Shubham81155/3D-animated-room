// Device bench: proves camera, mic, depth model and on-device voice work here.
// It runs the same depth and voice modules as camera mode.
import { COMMANDS } from './commands.js';
import { startVoice } from './voice.js';

const VOICE_MODEL = './models/vosk-model-small-en-us-0.15.tar.gz';

const list = document.getElementById('report');
const startButton = document.getElementById('start');
const stopButton = document.getElementById('stop');
const video = document.getElementById('cam');

const line = (cls, text) => {
  const li = document.createElement('li');
  li.className = cls; li.textContent = text; list.appendChild(li);
  console.log('[bench]', cls.toUpperCase(), text);
  return li;
};
const ok = (t) => line('ok', t), fail = (t) => line('fail', t), info = (t) => line('info', t);
const ms = (t0) => Math.round(performance.now() - t0) + ' ms';

let session = null; // what the current run holds: {stopped, stream, depth, voice}

function stop() {
  const s = session;
  if (!s || s.stopped) return;
  s.stopped = true;
  s.voice?.stop(); // mic and audio
  s.stream?.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
  s.depth?.dispose();
  startButton.disabled = false;
  stopButton.disabled = true;
  info('stopped: camera, mic and audio released');
}

function drawDepth({ data, w, h }) {
  const canvas = document.getElementById('depth');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d'), img = ctx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = data[i] * 255;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

async function runDepth(s, camOk, gpu) {
  try {
    const { loadDepth } = await import('./depth.js');
    const t0 = performance.now();
    const depth = await loadDepth();
    if (s.stopped) { depth.dispose(); return; }
    s.depth = depth;
    ok(`depth model loaded (${depth.backend}, ${depth.dtype}) in ${ms(t0)}`);
    if (depth.backend === 'wasm') {
      info(gpu ? 'WebGPU depth failed, fell back to WASM' : 'no WebGPU, depth uses WASM');
    }
    if (!camOk) { info('inference skipped (no camera)'); return; }
    const before = depth.backend;
    const t1 = performance.now();
    const result = await depth.estimate(video);
    if (s.stopped) return;
    ok(`depth inference (${depth.backend}, ${depth.dtype}) ${ms(t1)}`);
    if (depth.backend !== before) info('WebGPU failed during inference, fell back to WASM');
    drawDepth(result);
    info(`depth map ${result.w}x${result.h}`);
  } catch (e) {
    if (!s.stopped) fail('Depth model failed: ' + (e && e.message || e));
  }
}

async function runVoice(s) {
  const t0 = performance.now();
  let listening = false;
  const finals = [];
  let heard = null;
  s.voice = startVoice({
    modelUrl: VOICE_MODEL,
    words: ['orb', ...COMMANDS],
    onState: (state, message) => {
      if (s.stopped) return;
      if (state === 'error') fail(message);
      else if (state === 'listening' && !listening) {
        listening = true;
        ok(`mic ok, voice model loaded, listening after ${ms(t0)} - say "orb cyberpunk"`);
        heard = info('heard: (nothing yet)');
      }
    },
    onText: (text) => {
      if (s.stopped || !heard) return;
      finals.push(text);
      heard.textContent = 'heard: ' + finals.slice(-8).join(' | ');
      console.log('[bench] HEARD', text);
    },
  });
  await s.voice;
}

async function run(s) {
  info(`isolated: ${self.crossOriginIsolated}, secure context: ${self.isSecureContext}`);
  if (!navigator.mediaDevices) { fail('Camera/mic unavailable: page must be on localhost or https.'); return; }

  // XR
  try {
    const xr = navigator.xr && await navigator.xr.isSessionSupported('immersive-ar');
    (xr ? ok : info)(`immersive-ar: ${xr ? 'supported' : 'not supported (expected on PC)'}`);
  } catch (e) { info('immersive-ar: not supported (' + e.message + ')'); }

  // Camera
  let camOk = false;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
    if (s.stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
    s.stream = stream;
    video.srcObject = stream; await video.play();
    ok(`camera ok ${video.videoWidth}x${video.videoHeight}`); camOk = true;
  } catch (e) {
    if (!s.stopped) fail(`Camera failed: ${e.name} - ${e.message}. Allow camera access or plug one in.`);
  }
  if (s.stopped) return;

  // WebGPU
  let gpu = false;
  try { gpu = !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch (_) {}
  (gpu ? ok : info)(`WebGPU: ${gpu ? 'available' : 'not available'}`);
  if (s.stopped) return;

  await runDepth(s, camOk, gpu);
  if (!s.stopped) await runVoice(s);
}

startButton.addEventListener('click', () => {
  startButton.disabled = true;
  stopButton.disabled = false;
  list.textContent = '';
  const s = session = { stopped: false };
  run(s).catch((e) => fail('Bench crashed: ' + (e && e.message || e)));
});
stopButton.addEventListener('click', stop);
