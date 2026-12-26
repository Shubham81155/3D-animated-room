// The orb's speaking voice: the computer's own speech synthesis. Only voices that run on this computer are used.

/** Returns { say(text), stop(), speaking }. `onTalk(true|false)` fires as speech starts and ends. */
export function createSpeech(onTalk) {
  const synth = window.speechSynthesis;
  let current = null, guard = 0;
  function voice() {
    const local = synth.getVoices().filter((v) => v.localService && /^en/i.test(v.lang));
    return local.find((v) => /zira|hazel|heera|samantha|female/i.test(v.name)) || local[0] || null;
  }
  function end(u) {
    if (u && u !== current) return;
    clearTimeout(guard);
    if (current) { current = null; onTalk(false); }
  }
  if (synth) synth.getVoices(); // starts loading the list
  return {
    get speaking() { return !!current; },
    say(text) {
      const v = synth && voice();
      if (!v) return false;
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.voice = v; u.lang = v.lang; u.rate = 1.0; u.pitch = 1.15;
      u.onend = u.onerror = () => end(u);
      if (!current) onTalk(true);
      current = u;
      clearTimeout(guard);
      guard = setTimeout(() => end(u), 1500 + text.length * 110); // some browsers never report the end
      synth.speak(u);
      return true;
    },
    stop() { if (synth) synth.cancel(); end(current); },
  };
}
