/**
 * Compone la música original del juego, un vals en re menor de 32 compases, y la guarda en
 * public/musica/villabruma.mp3. Necesita ffmpeg.  Uso: npm run music:build
 */
import { spawnSync } from 'node:child_process';

const RATE = 44100;
const BEAT = 60 / 104;
const BARS = 32;
const length = Math.round(BARS * 3 * BEAT * RATE);
const mix = new Float32Array(length);

const SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** "Bb4" → frecuencia en Hz */
function frequency(note) {
  const [, letter, accidental, octave] = /^([A-G])([#b]?)(\d)$/.exec(note);
  const midi = 12 * (Number(octave) + 1) + SEMITONES[letter] + ({ '#': 1, b: -1 }[accidental] ?? 0);
  return 440 * 2 ** ((midi - 69) / 12);
}

/** Suma una nota; lo que sobra al final continúa al principio, para que el bucle no se note. */
function play(note, beat, beats, { gain, decay, partials, attack = 0.004 }) {
  const hz = frequency(note);
  const start = Math.round(beat * BEAT * RATE);
  const total = Math.round((beats * BEAT + decay) * RATE);
  for (let i = 0; i < total; i += 1) {
    const t = i / RATE;
    const envelope = Math.min(1, t / attack) * Math.exp(-t / decay) * Math.min(1, (total - i) / 800);
    let sample = 0;
    for (const [multiple, level] of partials) sample += level * Math.sin(2 * Math.PI * hz * multiple * t);
    mix[(start + i) % length] += sample * envelope * gain;
  }
}

const MUSIC_BOX = { gain: 0.2, decay: 0.75, partials: [[1, 1], [3, 0.22], [5.4, 0.08]] };
const PIZZICATO = { gain: 0.25, decay: 0.4, partials: [[1, 1], [2, 0.35], [3, 0.12]] };
const CHORD = { gain: 0.05, decay: 0.28, attack: 0.012, partials: [[1, 1], [2, 0.5], [3, 0.25]] };

const CHORDS = {
  Dm: ['D2', 'F3', 'A3', 'D4'], Gm: ['G2', 'G3', 'Bb3', 'D4'], A7: ['A2', 'G3', 'C#4', 'E4'],
  Bb: ['Bb2', 'F3', 'Bb3', 'D4'], F: ['F2', 'F3', 'A3', 'C4'], C: ['C3', 'E3', 'G3', 'C4'], Em: ['E2', 'G3', 'Bb3', 'E4'],
};
// Cada compás: acorde y melodía ("nota:pulsos"; "-" es silencio).
const A = [
  ['Dm', 'D5:1.5 E5:.5 A4:1'], ['Dm', 'F5:2 D5:1'], ['Gm', 'Bb5:1 G5:.5 A5:.5 G5:1'], ['Dm', 'F5:2 -:1'],
  ['Em', 'E5:1 G5:1 Bb4:1'], ['A7', 'C#5:1.5 D5:.5 E5:1'],
];
const THEME = [
  ...A, ['Bb', 'F5:1 D5:1 Bb4:1'], ['A7', 'A4:2 -:1'],
  ...A, ['A7', 'G5:.5 F5:.5 E5:1 C#5:1'], ['Dm', 'D5:2 -:1'],
  ['F', 'C5:1 A5:1.5 G5:.5'], ['C', 'E5:2 G5:1'], ['Gm', 'Bb5:1.5 A5:.5 D5:1'], ['Dm', 'F5:2 A4:1'],
  ['Bb', 'D5:1 F5:1 Bb5:1'], ['F', 'A5:1.5 F5:.5 C5:1'], ['Em', 'G5:1 E5:.5 Bb4:.5 G4:1'], ['A7', 'A4:1 C#5:1 E5:1'],
  ...A, ['A7', 'G5:.5 F5:.5 E5:1 C#5:1'], ['Dm', 'D5:1 A4:1 D4:1'],
];
if (THEME.length !== BARS) throw new Error(`Hay ${THEME.length} compases`);

THEME.forEach(([chord, melody], bar) => {
  const [bass, ...upper] = CHORDS[chord];
  play(bass, bar * 3, 1, PIZZICATO);
  for (const beat of [1, 2]) for (const note of upper) play(note, bar * 3 + beat, 0.5, CHORD);
  let at = bar * 3;
  for (const token of melody.split(' ')) {
    const [note, beats] = token.split(':');
    if (note !== '-') play(note, at, Number(beats), MUSIC_BOX);
    at += Number(beats);
  }
});

const peak = mix.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
const pcm = Buffer.from(mix.map((v) => (v / peak) * 0.8).buffer);
const output = new URL('../public/musica/villabruma.mp3', import.meta.url);
const result = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-',
  '-b:a', '80k', decodeURIComponent(output.pathname)], { input: pcm, stdio: ['pipe', 'inherit', 'inherit'] });
if (result.status !== 0) throw new Error('ffmpeg ha fallado');
console.log(`villabruma.mp3: ${(length / RATE).toFixed(1)} s`);
