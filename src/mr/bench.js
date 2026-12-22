// Device bench: proves camera, mic, depth model and on-device voice work here.
// Pinned CDN versions (checked 2026-12-22).
const TRANSFORMERS = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2';
const VOSK = 'https://cdn.jsdelivr.net/npm/vosk-browser@0.0.8/dist/vosk.js';
const DEPTH_MODEL = 'onnx-community/depth-anything-v2-small';
const VOSK_MODEL = './models/vosk-model-small-en-us-0.15.tar.gz';
// "cyberpunk" and "remap" are not in the small model's vocabulary (vosk silently
// drops them), so they are listened for as two words and joined again.
const GRAMMAR = JSON.stringify(['orb', 'next', 'back', 'reality', 'minecraft',
  'medieval', 'cyber punk', 'ocean', 're map', '[unk]']);
const joinWords = (t) => t.replace(/\bcyber punk\b/g, 'cyberpunk').replace(/\bre map\b/g, 'remap');

const list = document.getElementById('report');
const line = (cls, text) => {
  const li = document.createElement('li');
  li.className = cls; li.textContent = text; list.appendChild(li);
  console.log('[bench]', cls.toUpperCase(), text);
  return li;
};
const ok = (t) => line('ok', t), fail = (t) => line('fail', t), info = (t) => line('info', t);
const ms = (t0) => Math.round(performance.now() - t0) + ' ms';
const loadScript = (src) => new Promise((res, rej) => {
  const s = document.createElement('script');
  s.src = src; s.onload = res; s.onerror = () => rej(new Error('failed to load ' + src));
  document.head.appendChild(s);
});

// Vosk.createModel never settles when the worker reports an error, so listen ourselves.
const loadVoiceModel = (url) => new Promise((resolve, reject) => {
  const model = new Vosk.Model(url);
  const timer = setTimeout(() => reject(new Error('voice model did not load within 3 minutes')), 180000);
  const done = (f, v) => { clearTimeout(timer); f(v); };
  model.on('load', (m) => (m.result ? done(resolve, model) : done(reject, new Error('voice model failed to load'))));
  model.on('error', (m) => done(reject, new Error(m.error)));
});

async function run() {
  info(`isolated: ${self.crossOriginIsolated}, secure context: ${self.isSecureContext}`);
  if (!navigator.mediaDevices) { fail('Camera/mic unavailable: page must be on localhost or https.'); return; }

  // XR
  try {
    const xr = navigator.xr && await navigator.xr.isSessionSupported('immersive-ar');
    (xr ? ok : info)(`immersive-ar: ${xr ? 'supported' : 'not supported (expected on PC)'}`);
  } catch (e) { info('immersive-ar: not supported (' + e.message + ')'); }

  // Camera
  const video = document.getElementById('cam');
  let camOk = false;
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
    video.srcObject = s; await video.play();
    ok(`camera ok ${video.videoWidth}x${video.videoHeight}`); camOk = true;
  } catch (e) { fail(`Camera failed: ${e.name} - ${e.message}. Allow camera access or plug one in.`); }

  // Mic
  let micStream = null;
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    ok('mic ok');
  } catch (e) { fail(`Mic failed: ${e.name} - ${e.message}. Allow microphone access.`); }

  // WebGPU
  let gpu = false;
  try { gpu = !!(navigator.gpu && await navigator.gpu.requestAdapter()); } catch (_) {}
  (gpu ? ok : info)(`WebGPU: ${gpu ? 'available' : 'not available (depth will use WASM)'}`);

  // Depth
  try {
    const { pipeline, env } = await import(TRANSFORMERS);
    let backend = gpu ? 'webgpu' : 'wasm', depth;
    const t0 = performance.now();
    try {
      depth = await pipeline('depth-estimation', DEPTH_MODEL, { device: backend, dtype: backend === 'webgpu' ? 'fp32' : 'q8' });
    } catch (e) {
      if (backend === 'wasm') throw e;
      info('WebGPU depth failed (' + e.message + '); falling back to WASM');
      backend = 'wasm';
      depth = await pipeline('depth-estimation', DEPTH_MODEL, { device: 'wasm', dtype: 'q8' });
    }
    ok(`depth model loaded (${backend}) in ${ms(t0)}`);
    if (camOk) {
      const c = document.createElement('canvas');
      c.width = video.videoWidth; c.height = video.videoHeight;
      c.getContext('2d').drawImage(video, 0, 0);
      const t1 = performance.now();
      const out = await depth(c.toDataURL('image/jpeg', 0.9));
      ok(`depth inference (${backend}) ${ms(t1)}`);
      const d = out.depth; // RawImage, 1 channel 0..255
      const dc = document.getElementById('depth');
      dc.width = d.width; dc.height = d.height;
      const ctx = dc.getContext('2d'), img = ctx.createImageData(d.width, d.height);
      for (let i = 0; i < d.width * d.height; i++) {
        const v = d.data[i * d.channels]; img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      let mn = 255, mx = 0; for (let i = 0; i < d.data.length; i += d.channels) { mn = Math.min(mn, d.data[i]); mx = Math.max(mx, d.data[i]); }
      info(`depth map ${d.width}x${d.height}, value range ${mn}..${mx}`);
    }
  } catch (e) { fail('Depth model failed: ' + (e && e.message || e)); }

  // Vosk
  if (!micStream) { fail('Voice skipped: no mic.'); return; }
  try {
    await loadScript(VOSK);
    const t0 = performance.now();
    const model = await loadVoiceModel(VOSK_MODEL);
    ok(`vosk model loaded in ${ms(t0)}`);
    const ac = new AudioContext();
    const rec = new model.KaldiRecognizer(ac.sampleRate, GRAMMAR);
    const heard = info('heard: (listening)');
    let finals = [];
    rec.on('result', (m) => {
      const raw = m.result && m.result.text; if (!raw) return;
      const t = joinWords(raw);
      finals.push(t); heard.textContent = 'heard: ' + finals.join(' | ');
      console.log('[bench] HEARD', t, '(raw: ' + raw + ')');
    });
    rec.on('partialresult', (m) => {
      const t = m.result && joinWords(m.result.partial || '');
      if (t) heard.textContent = 'heard: ' + finals.join(' | ') + ' ... ' + t;
    });
    const src = ac.createMediaStreamSource(micStream);
    const proc = ac.createScriptProcessor(4096, 1, 1);
    proc.onaudioprocess = (ev) => {
      try { rec.acceptWaveformFloat(ev.inputBuffer.getChannelData(0), ac.sampleRate); } catch (_) {}
    };
    src.connect(proc); proc.connect(ac.destination);
    if (ac.state !== 'running') await ac.resume();
    ok(`listening (audio ${ac.sampleRate} Hz) - say "orb cyberpunk"`);
  } catch (e) { fail('Voice failed: ' + (e && e.message || e)); }
}

document.getElementById('start').addEventListener('click', (ev) => {
  ev.target.disabled = true;
  run().catch((e) => fail('Bench crashed: ' + (e && e.message || e)));
});
