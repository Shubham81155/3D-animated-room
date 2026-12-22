export const COMMANDS = ['next', 'back', 'reality', 'minecraft', 'medieval', 'cyberpunk', 'ocean', 'remap'];
const SET = new Set(COMMANDS);

/** "orb <command>" (command within 2 words after the wake word) -> {cmd} | null. */
export function parseCommand(text) {
  if (typeof text !== 'string') return null;
  const words = text.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    if (words[i] !== 'orb') continue;
    for (let j = i + 1; j <= i + 2 && j < words.length; j++) {
      if (SET.has(words[j])) return { cmd: words[j] };
    }
  }
  return null;
}
