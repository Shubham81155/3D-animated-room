// On-device speech recognition (vosk-browser, WASM). No audio leaves the machine.
// vosk-browser 0.0.8 ships UMD only; importing it as a module side-effect sets globalThis.Vosk.
const VOSK_URL = 'https://cdn.jsdelivr.net/npm/vosk-browser@0.0.8/dist/vosk.js';

// Words missing from the small English model's vocabulary, spoken as word pairs instead.
// onText always receives the single command word.
const SPOKEN_AS = { cyberpunk: 'cyber punk', remap: 're map' };

const BATCH = 4096; // samples per message to the recogniser
const LOAD_TIMEOUT_MS = 60000;
const IMPORT_TIMEOUT_MS = 30000;
const HEARD_MS = 300;

const WORKLET_SRC = `
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(${BATCH}); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.buf[this.n++] = ch[i];
      if (this.n === this.buf.length) {
        this.port.postMessage(this.buf, [this.buf.buffer]);
        this.buf = new Float32Array(${BATCH});
        this.n = 0;
      }
    }
    return true;
  }
}
registerProcessor('vosk-tap', Tap);`;

// Returns Promise<{stop()}>. The promise itself also has stop(), to cancel while loading.
// Failures are reported through onState('error', message); the promise does not reject.
// Optional: onLevel(0..1) gets the loudness of each audio batch; onUnclear() runs when speech matched no known word.
export function startVoice({ modelUrl, words, onText, onState, onLevel, onUnclear }) {
  const state = (s, msg) => { try { onState && onState(s, msg); } catch (e) { console.error(e); } };
  let stopped = false, muted = false;
  let model, stream, ctx, node, source, loadTimer, heardTimer, cancel;
  const cancelled = new Promise((resolve) => { cancel = resolve; });

  const stop = () => {
    if (stopped) return;
    stopped = true;
    cancel();
    clearTimeout(loadTimer);
    clearTimeout(heardTimer);
    try { if (node) { if (node.port) node.port.onmessage = null; else node.onaudioprocess = null; } } catch (e) {}
    try { source && source.disconnect(); } catch (e) {}
    try { node && node.disconnect(); } catch (e) {}
    try { stream && stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
    try { ctx && ctx.close().catch(() => {}); } catch (e) {}
    // Killing the worker frees the model and recogniser, even mid-load.
    try { model && model.worker.terminate(); } catch (e) {}
  };

  // Stop everything and report one error; later failures are ignored.
  const die = (msg, detail) => {
    if (stopped) return;
    stop();
    state('error', detail ? `${msg} (${detail})` : msg);
  };

  // Vosk.createModel() never settles on a failed download, so drive the Model directly.
  const loadModel = (Vosk, url) => new Promise((resolve, reject) => {
    const m = new Vosk.Model(url);
    model = m;
    let loaded = false;
    const failed = (detail) => {
      if (loaded) return die('The voice engine stopped working.', detail);
      clearTimeout(loadTimer);
      reject(new Error(detail || 'unknown error'));
    };
    loadTimer = setTimeout(() => failed('timed out'), LOAD_TIMEOUT_MS);
    m.on('load', (msg) => {
      if (!msg.result) return failed('the engine could not read it');
      loaded = true;
      clearTimeout(loadTimer);
      resolve(m);
    });
    m.on('error', (msg) => failed(msg.error));
    m.worker.onerror = (e) => failed(e.message || 'worker crashed');
  });

  const run = async () => {
    state('loading', 'Loading the on-device voice model…');
    await null; // errors must not arrive before the caller has our return value
    if (stopped) return;

    // Microphone first, so permission problems show up before the big download.
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return die('Voice needs a secure page (https or localhost) and a browser with microphone support.');
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
    } catch (e) {
      const name = e && e.name;
      if (name === 'NotAllowedError' || name === 'SecurityError') return die('Microphone access was denied. To use voice, allow the microphone for this page, then reload.');
      if (name === 'NotFoundError' || name === 'OverconstrainedError') return die('No microphone was found on this device.');
      return die('The microphone could not be opened.', (e && e.message) || name);
    }
    if (stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
    stream.getAudioTracks()[0].addEventListener('ended', () => die('The microphone was disconnected. Reconnect it, allow the microphone for this page, then reload.'));

    let Vosk;
    try {
      const slow = new Promise((_, reject) => { loadTimer = setTimeout(() => reject(new Error('timed out')), IMPORT_TIMEOUT_MS); });
      await Promise.race([import(VOSK_URL), cancelled, slow]);
      clearTimeout(loadTimer);
      if (stopped) return;
      Vosk = globalThis.Vosk;
      if (!Vosk) throw new Error('vosk-browser did not load');
    } catch (e) {
      return die('The voice engine failed to load (network?).', e && e.message);
    }

    try {
      await Promise.race([loadModel(Vosk, new URL(modelUrl, location.href).href), cancelled]);
    } catch (e) {
      return die(`The voice model failed to load (${modelUrl}). Run python scripts/get_models.py.`, e && e.message);
    }
    if (stopped) return;

    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') {
        // Started without a click (voice remembered from last time): the browser may wait for one.
        const wake = () => { ctx.resume().catch(() => {}); };
        const asleep = setTimeout(() => state('asleep'), 300);
        for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, wake, true);
        try { await Promise.race([ctx.resume(), cancelled]); } finally {
          clearTimeout(asleep);
          for (const type of ['pointerdown', 'keydown']) window.removeEventListener(type, wake, true);
        }
      }
      if (stopped) return;
      const grammar = JSON.stringify([...words.map((w) => SPOKEN_AS[w] || w), '[unk]']);
      const recognizer = new model.KaldiRecognizer(ctx.sampleRate, grammar);
      recognizer.on('result', (m) => {
        let text = ((m.result && m.result.text) || '').trim();
        for (const [word, spoken] of Object.entries(SPOKEN_AS)) text = text.replaceAll(spoken, word);
        if (stopped) return;
        if (/^(\[unk\]\s*)+$/.test(text)) { onUnclear && onUnclear(); if (text === '[unk]') return; }
        if (!text) return;
        clearTimeout(heardTimer);
        state('heard', text);
        heardTimer = setTimeout(() => state('listening'), HEARD_MS);
        onText && onText(text);
      });
      recognizer.on('error', (m) => die('Voice recognition hit an error.', m && m.error));

      source = ctx.createMediaStreamSource(stream);
      const feed = (f32) => {
        if (stopped || muted) return;
        if (onLevel) {
          let sum = 0;
          for (let i = 0; i < f32.length; i++) sum += f32[i] * f32[i];
          onLevel(Math.sqrt(sum / f32.length));
        }
        try { recognizer.acceptWaveformFloat(f32, ctx.sampleRate); } catch (e) { die('Voice recognition hit an error.', e && e.message); }
      };
      let usedWorklet = false;
      if (ctx.audioWorklet) {
        const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
        try {
          await Promise.race([ctx.audioWorklet.addModule(url), cancelled]);
          if (stopped) return;
          node = new AudioWorkletNode(ctx, 'vosk-tap', { numberOfOutputs: 0 });
          node.port.onmessage = (ev) => feed(ev.data);
          source.connect(node);
          usedWorklet = true;
        } catch (e) {
          node = null;
        } finally {
          URL.revokeObjectURL(url);
        }
      }
      if (stopped) return;
      if (!usedWorklet) {
        node = ctx.createScriptProcessor(BATCH, 1, 1);
        node.onaudioprocess = (ev) => feed(new Float32Array(ev.inputBuffer.getChannelData(0)));
        source.connect(node);
        node.connect(ctx.destination); // ScriptProcessor must be connected to run; output is silent
      }
    } catch (e) {
      return die('Voice recognition could not start.', e && e.message);
    }

    state('listening');
  };

  // Muted: the sound is dropped, so the page can talk without hearing itself.
  const setMuted = (on) => { muted = on; };
  return Object.assign(run().then(() => ({ stop })), { stop, setMuted });
}
