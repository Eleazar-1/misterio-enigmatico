/** Efectos cortos sintetizados con WebAudio (sin archivos ni música de terceros). */
const KEY = 'misterio-silencio';
let context = null;

export const isMuted = () => localStorage.getItem(KEY) === '1';
export const setMuted = (muted) => localStorage.setItem(KEY, muted ? '1' : '0');

function tone(frequency, start, duration, { type = 'sine', gain = 0.12 } = {}) {
  const oscillator = context.createOscillator();
  const volume = context.createGain();
  const at = context.currentTime + start;
  oscillator.type = type;
  oscillator.frequency.value = frequency;
  volume.gain.setValueAtTime(gain, at);
  volume.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  oscillator.connect(volume).connect(context.destination);
  oscillator.start(at);
  oscillator.stop(at + duration);
}

const EFFECTS = {
  pen: () => tone(1800, 0, 0.04, { type: 'triangle', gain: 0.04 }),
  success: () => [784, 988, 1319].forEach((f, i) => tone(f, i * 0.09, 0.6)),
  fail: () => [220, 165].forEach((f, i) => tone(f, i * 0.14, 0.3, { type: 'triangle' })),
  merge: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.06, 0.5)),
  alert: () => tone(440, 0, 0.25, { type: 'triangle' }),
};

export function play(name) {
  if (isMuted()) return;
  try {
    context ??= new AudioContext();
    if (context.state === 'suspended') context.resume();
    EFFECTS[name]();
  } catch {
    // Sin audio disponible: el juego sigue en silencio.
  }
}
