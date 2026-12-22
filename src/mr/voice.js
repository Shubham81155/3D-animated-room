// On-device speech recognition (vosk-browser, WASM). No audio leaves the machine.
// vosk-browser 0.0.8 ships UMD only; importing it as a module side-effect sets globalThis.Vosk.
const VOSK_URL = 'https://cdn.jsdelivr.net/npm/vosk-browser@0.0.8/dist/vosk.js';

// Words missing from the small English model's vocabulary, spoken as word pairs instead.
// onText always receives the single command word.
const SPOKEN_AS = { cyberpunk: 'cyber punk', remap: 're map' };

const WORKLET_SRC = `
class Tap extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch && ch.length) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor('vosk-tap', Tap);`;

export async function startVoice({ modelUrl, words, onText, onState }) {
  const state = (s, msg) => { try { onState && onState(s, msg); } catch (e) { console.error(e); } };
  let stopped = false;
  let model, recognizer, stream, ctx, node, source;

  const stop = () => {
    stopped = true;
    try { node && (node.port ? (node.port.onmessage = null) : (node.onaudioprocess = null)); } catch (e) {}
    try { source && source.disconnect(); } catch (e) {}
    try { node && node.disconnect(); } catch (e) {}
    try { stream && stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
    try { ctx && ctx.close(); } catch (e) {}
    try { recognizer && recognizer.remove(); } catch (e) {}
    try { model && model.terminate(); } catch (e) {}
  };

  const fail = (msg) => { stop(); state('error', msg); return { stop }; };

  state('loading', 'Loading the on-device voice model…');

  // Microphone first, so permission problems show up before the big download.
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return fail('Voice needs a secure page (https or localhost) and a browser with microphone support.');
  }
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
    });
  } catch (e) {
    const name = e && e.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') return fail('Microphone access was denied. Allow the microphone and try again.');
    if (name === 'NotFoundError' || name === 'OverconstrainedError') return fail('No microphone was found on this device.');
    return fail('The microphone could not be opened: ' + ((e && e.message) || name || 'unknown error'));
  }

  try {
    await import(VOSK_URL);
    const Vosk = globalThis.Vosk;
    if (!Vosk) throw new Error('vosk-browser did not load');
    model = await Vosk.createModel(modelUrl);
  } catch (e) {
    return fail('The voice model failed to load (' + modelUrl + '). Run scripts/get_models.py and check your connection.');
  }
  if (stopped) return { stop };

  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') await ctx.resume();
    const grammar = JSON.stringify([...words.map((w) => SPOKEN_AS[w] || w), '[unk]']);
    recognizer = new model.KaldiRecognizer(ctx.sampleRate, grammar);
    recognizer.on('result', (m) => {
      let text = ((m.result && m.result.text) || '').trim();
      for (const [word, spoken] of Object.entries(SPOKEN_AS)) text = text.replaceAll(spoken, word);
      if (!text || text === '[unk]' || stopped) return;
      state('heard', text);
      onText && onText(text);
      state('listening');
    });
    recognizer.on('error', () => { if (!stopped) state('error', 'Voice recognition hit an error.'); });

    source = ctx.createMediaStreamSource(stream);
    const feed = (f32) => { if (!stopped) { try { recognizer.acceptWaveformFloat(f32, ctx.sampleRate); } catch (e) { console.error('acceptWaveform failed', e); } } };
    let usedWorklet = false;
    if (ctx.audioWorklet) {
      try {
        const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
        await ctx.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);
        node = new AudioWorkletNode(ctx, 'vosk-tap', { numberOfOutputs: 0 });
        node.port.onmessage = (ev) => feed(ev.data);
        source.connect(node);
        usedWorklet = true;
      } catch (e) { node = null; }
    }
    if (!usedWorklet) {
      node = ctx.createScriptProcessor(4096, 1, 1);
      node.onaudioprocess = (ev) => feed(new Float32Array(ev.inputBuffer.getChannelData(0)));
      source.connect(node);
      node.connect(ctx.destination); // ScriptProcessor must be connected to run; output is silent
    }
  } catch (e) {
    return fail('Voice recognition could not start: ' + ((e && e.message) || 'unknown error'));
  }

  state('listening');
  return { stop };
}
