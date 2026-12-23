'use strict';
// Makes the launcher's background music: original tunes, written out below as notes and played
// by a small synth with PICO-8 style waves. Needs ffmpeg on the PATH.
//   node build/compose-music.js [folder for .wav copies]
// Writes src/renderer/music/*.ogg and prints the length of each loop for src/renderer/music.js.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const RATE = 44100;
const OVER = 4;             // notes are drawn at four times the rate, so square waves stay clean
const PAD = 4410;           // a little of the loop repeated at both ends, so the format cannot spoil the join
const LOUDNESS = -20;       // LUFS, the same for every track

// ---- Notes ----------------------------------------------------------------------------------
const LETTERS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pitchClass = (name) => LETTERS[name[0]] + (name[1] === '#' ? 1 : name[1] === 'b' ? -1 : 0);
const midi = (name) => pitchClass(name) + 12 * (Number(name.at(-1)) + 1);
const hertz = (note) => 440 * 2 ** ((note - 69) / 12);

const SHAPES = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], 9: [0, 4, 10, 14], m9: [0, 3, 10, 14] };
function chord(name) {
  const [, root, shape, bass] = name.match(/^([A-G][#b]?)([^/]*)(?:\/(.+))?$/);
  const base = (pitchClass(root) + 12) % 12;
  return { tones: SHAPES[shape].map((n) => (base + n) % 12), low: (pitchClass(bass || root) + 12) % 12 };
}
// The chord's notes from `from` upwards, going round as often as needed.
function voicing(name, from, count) {
  const { tones } = chord(name);
  const notes = [];
  for (let n = from; notes.length < count; n++) if (tones.includes(n % 12)) notes.push(n);
  return notes;
}
const bassNote = (name, from = 33) => { let n = from; while (n % 12 !== chord(name).low) n++; return n; };

// "E5:4 -:2" is an E for four steps, then two steps of silence. Bars are split by |.
function melody(text, barSteps) {
  const notes = [];
  text.trim().split('|').forEach((bar, b) => {
    let at = b * barSteps;
    for (const word of bar.trim().split(/\s+/)) {
      const [name, length] = word.split(':');
      if (name !== '-') notes.push({ at, length: Number(length), note: midi(name) });
      at += Number(length);
    }
    if (at !== (b + 1) * barSteps) throw new Error(`Bar ${b + 1} has ${at - b * barSteps} steps: ${bar}`);
  });
  return notes;
}

// ---- Synth ----------------------------------------------------------------------------------
const tri = (p) => 1 - 4 * Math.abs(p - 0.5);
const WAVES = {
  triangle: tri,
  square: (p) => (p < 0.5 ? 0.6 : -0.6),
  pulse: (p) => (p < 0.28 ? 0.72 : -0.28),
  tilted: (p) => (p < 0.875 ? (2 * p) / 0.875 - 1 : (2 * (1 - p)) / 0.125 - 1),
  organ: (p) => 0.62 * tri(p) + 0.38 * tri((p * 2) % 1),
  phaser: (p, t, f) => 0.55 * tri(p) + 0.45 * tri((((p + t * f * 0.006) % 1) + 1) % 1),
};

function random(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 2147483648 - 1; };
}

function render(song) {
  const { step, bars, barSteps, swing = 0 } = song;
  const length = step * barSteps * bars;       // in samples, always whole
  const size = length * OVER;
  const fast = RATE * OVER;
  const dry = [new Float32Array(size), new Float32Array(size)];
  const wet = new Float32Array(size);
  // Every other step comes late when a tune swings.
  const time = (at) => Math.round((at + (at % 2 === 1 ? swing : 0)) * step) * OVER;

  // Everything is written round and round the loop, so a note may ring past its end.
  function write(start, count, sample, { pan = 0, echo = 0 }) {
    const left = Math.cos((pan + 1) * Math.PI / 4) * Math.SQRT2;
    const right = Math.sin((pan + 1) * Math.PI / 4) * Math.SQRT2;
    for (let i = 0; i < count; i++) {
      const v = sample(i / fast);
      const k = (start + i) % size;
      dry[0][k] += v * left;
      dry[1][k] += v * right;
      wet[k] += v * echo;
    }
  }

  function play(at, steps, note, voice) {
    const { wave, volume, attack = 0.004, decay = 0.25, sustain = 0.6, release = 0.06, vibrato = 0, gate = 0.92, cut = 0 } = voice;
    const shape = WAVES[wave];
    const f = hertz(note);
    const held = Math.max(0.03, (time(at + steps) - time(at)) / fast * gate);
    let phase = 0;
    let smooth = 0;
    const soften = cut ? 1 - Math.exp(-2 * Math.PI * cut / fast) : 1;
    const level = (t) => (t < attack ? t / attack : sustain + (1 - sustain) * Math.exp(-(t - attack) / decay));
    const end = level(held);
    write(time(at), Math.ceil((held + release) * fast), (t) => {
      const wobble = vibrato && t > 0.22 ? vibrato * Math.min(1, (t - 0.22) / 0.2) * Math.sin(2 * Math.PI * 5.4 * (t - 0.22)) : 0;
      phase = (phase + f * (1 + wobble) / fast) % 1;
      smooth += (shape(phase, t, f) - smooth) * soften;
      return volume * smooth * (t < held ? level(t) : end * (1 - (t - held) / release));
    }, voice);
  }

  const DRUMS = {
    kick: (rnd) => { let p = 0; return [0.2, (t) => { p += (46 + 110 * Math.exp(-t * 34)) / fast; return 0.95 * Math.sin(2 * Math.PI * p) * Math.exp(-t * 17); }]; },
    snare: (rnd) => { let l = 0; let p = 0; return [0.17, (t) => { l += (rnd() - l) * 0.24; p += (175 + 60 * Math.exp(-t * 50)) / fast; return (0.75 * l + 0.3 * Math.sin(2 * Math.PI * p)) * Math.exp(-t * 24); }]; },
    hat: (rnd) => { let l = 0; return [0.05, (t) => { const n = rnd(); l += (n - l) * 0.2; return 0.3 * (n - l) * Math.exp(-t * 85); }]; },
    open: (rnd) => { let l = 0; return [0.16, (t) => { const n = rnd(); l += (n - l) * 0.2; return 0.24 * (n - l) * Math.exp(-t * 26); }]; },
    tick: () => { let p = 0; return [0.04, (t) => { p += 1500 / fast; return 0.3 * Math.sin(2 * Math.PI * p) * Math.exp(-t * 110); }]; },
  };
  function drum(name, at, volume, options = {}) {
    const [seconds, sample] = DRUMS[name](random(at * 7919 + name.length * 104729 + 17));
    write(time(at), Math.ceil(seconds * fast), (t) => volume * sample(t) * Math.min(1, (seconds - t) / 0.01), options);
  }

  song.write({ play, drum });

  const out = [0, 1].map((side) => {
    // Down to the normal rate, through a filter that removes what would fold back.
    const taps = 95;
    const kernel = Array.from({ length: taps }, (_, i) => {
      const x = i - (taps - 1) / 2;
      const cut = 0.42 / OVER;
      const sinc = x === 0 ? 2 * cut : Math.sin(2 * Math.PI * cut * x) / (Math.PI * x);
      return sinc * (0.42 - 0.5 * Math.cos(2 * Math.PI * i / (taps - 1)) + 0.08 * Math.cos(4 * Math.PI * i / (taps - 1)));
    });
    const down = (source) => {
      const result = new Float32Array(length);
      for (let i = 0; i < length; i++) {
        let sum = 0;
        for (let k = 0; k < taps; k++) sum += kernel[k] * source[(i * OVER + k - 47 + size) % size];
        result[i] = sum;
      }
      return result;
    };
    return { dry: down(dry[side]), wet: side ? null : down(wet) };
  });

  // Echoes bounce from side to side. Going round until they settle makes the end lead into the start.
  const delay = Math.round(step * (song.echoSteps ?? 3));
  const back = song.echoBack ?? 0.42;
  const lines = [new Float32Array(length), new Float32Array(length)];
  const dark = [0, 0];
  for (let pass = 0; pass < 6; pass++) {
    for (let i = 0; i < length; i++) {
      const from = (i - delay + length) % length;
      dark[0] += (out[0].wet[from] + back * lines[1][from] - dark[0]) * 0.3;
      dark[1] += (back * lines[0][from] / 0.7 - dark[1]) * 0.3;
      lines[0][i] = dark[0];
      lines[1][i] = dark[1];
    }
  }

  // Soften the top a little and drop rumble. Twice round, for the same reason.
  return [0, 1].map((side) => {
    const result = new Float32Array(length);
    const soft = 1 - Math.exp(-2 * Math.PI * (song.tone ?? 7000) / RATE);
    const slow = 1 - Math.exp(-2 * Math.PI * 28 / RATE);
    let a = 0;
    let b = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < length; i++) {
        a += (out[side].dry[i] + lines[side][i] - a) * soft;
        b += (a - b) * slow;
        result[i] = a - b;
      }
    }
    return result;
  });
}

// ---- The tunes ------------------------------------------------------------------------------
const bpm = (beats, stepsPerBeat = 4) => Math.round(RATE * 60 / beats / stepsPerBeat);
const each = (text) => text.trim().split(/[\s|]+/);
const tune = (play, text, barSteps, fromBar, voice) => {
  for (const n of melody(text, barSteps)) play(n.at + fromBar * barSteps, n.length, n.note, voice);
};

// Bright and bouncy, in C.
const cartridgeClub = {
  id: 'cartridge-club',
  step: bpm(114), barSteps: 16, bars: 32, echoSteps: 3, echoBack: 0.35, tone: 6500,
  chords: each(`C E7 Am C7 F Fm C/G G7   C E7 Am C7 F Fm C/G G7
                Dm7 G7 Em7 A7 Dm7 G7 C C7   F G Em Am Dm G C G7`),
  lead: `G5:3 E5:3 C5:2 D5:2 E5:4 -:2 | E5:3 D5:3 B4:2 G#4:2 B4:4 -:2 | C5:3 E5:3 A5:2 G5:2 E5:4 C5:2 | Bb4:3 C5:3 E5:2 G5:6 -:2
       | A5:3 G5:3 F5:2 C5:2 F5:4 A5:2 | G#5:3 G5:3 F5:2 C5:2 F5:4 G#5:2 | G5:3 E5:3 C5:2 E5:2 G5:4 E5:2 | D5:3 F5:3 E5:2 D5:4 -:4
       | G5:3 E5:3 C5:2 D5:2 E5:4 G5:2 | G#5:3 E5:3 D5:2 B4:2 E5:4 -:2 | A5:3 E5:3 C5:2 E5:2 A5:4 B5:2 | C6:3 Bb5:3 G5:2 E5:6 -:2
       | F5:2 A5:2 C6:3 A5:3 F5:4 G5:2 | G#5:3 F5:3 C5:2 D5:2 F5:4 -:2 | E5:2 G5:2 C6:3 G5:3 E5:4 D5:2 | B4:3 D5:3 G5:2 D5:6 -:2
       | F5:6 E5:2 D5:4 A4:4 | B4:2 D5:2 F5:4 E5:2 D5:6 | G5:6 F5:2 E5:4 B4:4 | C#5:2 E5:2 G5:4 F5:2 E5:6
       | A5:6 G5:2 F5:4 D5:4 | G5:2 F5:2 D5:4 B4:4 D5:4 | E5:4 G5:4 C6:6 -:2 | Bb5:4 A5:2 G5:2 E5:4 -:4
       | A4:8 C5:8 | B4:8 D5:8 | G5:12 E5:4 | C5:8 -:8 | F5:8 A5:8 | G5:4 F5:4 D5:8 | E5:12 -:4 | -:4 G4:2 A4:2 B4:2 D5:2 F5:2 -:2`,
  write({ play, drum }) {
    const lead = { wave: 'pulse', volume: 0.2, decay: 0.2, sustain: 0.55, vibrato: 0.006, echo: 0.3, pan: 0.08, cut: 5200 };
    tune(play, this.lead, 16, 0, lead);
    this.chords.forEach((name, bar) => {
      const at = bar * 16;
      const calm = bar >= 24;
      const low = bassNote(name, 36);
      const bass = { wave: 'triangle', volume: 0.42, decay: 0.3, sustain: 0.6, gate: 0.8 };
      if (calm) { play(at, 7, low, bass); play(at + 8, 6, low + 7 > 50 ? low : low + 7, bass); }
      else [[0, 3, 0], [4, 2, 12], [6, 2, 0], [8, 3, 7], [12, 2, 12], [14, 2, 7]].forEach(([s, n, up]) => play(at + s, n, chord(name).tones.includes((low + up) % 12) ? low + up : low, bass));
      const notes = voicing(name, 60, 4);
      if (calm) {
        const arp = { wave: 'organ', volume: 0.1, decay: 0.12, sustain: 0.3, echo: 0.45, pan: -0.35 };
        [0, 1, 2, 3, 2, 1, 2, 3].forEach((n, i) => play(at + i * 2, 2, notes[n], arp));
      } else {
        // Short off-beat chords.
        for (const s of [2, 6, 10, 14]) notes.slice(0, 3).forEach((n, i) => play(at + s, 1.4, n, { wave: 'square', volume: 0.052, decay: 0.07, sustain: 0.3, pan: -0.4 + i * 0.12, echo: 0.1, cut: 3000 }));
      }
      if (calm && bar < 28) { for (const s of [4, 12]) drum('tick', at + s, 0.5, { pan: 0.3, echo: 0.3 }); return; }
      for (const s of bar % 2 ? [0, 7, 8] : [0, 8]) drum('kick', at + s, 0.42);
      for (const s of [4, 12]) drum('snare', at + s, 0.3);
      for (let s = 0; s < 16; s += 2) drum(s === 14 ? 'open' : 'hat', at + s, s % 4 ? 0.34 : 0.2, { pan: 0.25 });
      if (bar % 8 === 7) for (const s of [13, 14, 15]) drum('snare', at + s, 0.16 + (s - 13) * 0.05);
    });
  },
};

// Slow and sleepy, in F, for browsing late at night.
const nightShelf = {
  id: 'night-shelf',
  step: bpm(78), barSteps: 16, bars: 24, swing: 0.28, echoSteps: 6, echoBack: 0.4, tone: 4200,
  chords: each(`Fmaj7 Dm7 Gm7 C9 Am7 Dm7 Bbmaj7 C7   Bbmaj7 Am7 Gm7 Fmaj7 Bbmaj7 A7 Dm7 C7
                Fmaj7 Dm7 Gm7 C9 Am7 Dm7 Gm7 C9`),
  lead: `-:4 A4:2 C5:2 E5:6 C5:2 | D5:6 C5:2 A4:6 -:2 | -:4 Bb4:2 D5:2 F5:6 D5:2 | E5:4 D5:2 C5:2 Bb4:4 G4:4
       | -:4 C5:2 E5:2 G5:6 E5:2 | F5:6 E5:2 D5:4 A4:4 | D5:6 F5:2 A5:6 F5:2 | G5:8 E5:4 -:4
       | A5:4 F5:4 D5:6 -:2 | G5:4 E5:4 C5:6 -:2 | F5:4 D5:4 Bb4:4 D5:4 | C5:12 -:4
       | D5:4 F5:4 A5:6 -:2 | G5:4 E5:2 C#5:2 A4:8 | F5:6 E5:2 D5:8 | -:8 C5:2 D5:2 E5:2 G5:2
       | A5:6 G5:2 E5:4 C5:4 | D5:6 F5:2 A5:6 -:2 | G5:6 F5:2 D5:4 Bb4:4 | E5:4 D5:2 C5:2 D5:6 -:2
       | -:4 C5:2 E5:2 G5:6 E5:2 | F5:4 D5:4 A4:6 -:2 | Bb4:4 D5:4 F5:4 D5:4 | C5:10 -:6`,
  write({ play, drum }) {
    tune(play, this.lead, 16, 0, { wave: 'triangle', volume: 0.3, attack: 0.012, decay: 0.5, sustain: 0.55, release: 0.12, vibrato: 0.005, echo: 0.4, pan: 0.05 });
    this.chords.forEach((name, bar) => {
      const at = bar * 16;
      const middle = bar >= 8 && bar < 16;
      const low = bassNote(name, 33);
      const bass = { wave: 'triangle', volume: 0.44, attack: 0.01, decay: 0.6, sustain: 0.5, release: 0.08 };
      play(at, 6, low, bass);
      play(at + 7, 2, low, { ...bass, volume: 0.3 });
      play(at + 10, 5, low + 7, bass);
      // Soft chords, spread out one note after another.
      const keys = { wave: 'organ', volume: 0.085, attack: 0.015, decay: 0.8, sustain: 0.35, release: 0.25, echo: 0.2 };
      voicing(name, 55, 4).forEach((n, i) => {
        play(at, 7, n, { ...keys, pan: -0.45 + i * 0.3 });
        play(at + 10, 5, n, { ...keys, volume: 0.06, pan: -0.45 + i * 0.3 });
      });
      if (middle) voicing(name, 72, 4).forEach((n, i) => play(at + 8 + i * 2, 2, n, { wave: 'pulse', volume: 0.035, decay: 0.15, sustain: 0.3, echo: 0.6, pan: 0.5, cut: 2600 }));
      for (const s of bar % 2 ? [0, 7, 10] : [0, 10]) drum('kick', at + s, 0.42);
      for (const s of [4, 12]) drum('snare', at + s, 0.23, { echo: 0.08 });
      for (let s = 0; s < 16; s += 2) drum('hat', at + s, s % 4 ? 0.3 : 0.18, { pan: -0.25 });
      drum('hat', at + (bar % 2 ? 11 : 15), 0.16, { pan: -0.25 });
    });
  },
};

// Drifting arpeggios, in E minor, like the stars behind SPLORE.
const starPort = {
  id: 'star-port',
  step: bpm(104), barSteps: 16, bars: 32, echoSteps: 3, echoBack: 0.55, tone: 6000,
  chords: each(`Em Em Cmaj7 Cmaj7 G G D D   Em Em Cmaj7 Cmaj7 G G D D
                Am7 Am7 Bm7 Bm7 Cmaj7 Cmaj7 D D   Em Em Cmaj7 Cmaj7 G G D D`),
  lead: `-:8 B5:8 | -:16 | -:8 G5:8 | -:16 | -:8 D5:8 | -:16 | -:8 A5:8 | -:8 F#5:8
       | B4:6 E5:6 F#5:4 | G5:12 F#5:4 | E5:6 G5:6 B5:4 | A5:4 G5:12 | B5:6 G5:6 D5:4 | G5:12 A5:4 | F#5:6 A5:6 D5:4 | F#5:8 E5:8
       | C5:6 E5:6 A5:4 | G5:8 E5:8 | D5:6 F#5:6 B5:4 | A5:8 F#5:8 | E5:6 G5:6 C6:4 | B5:8 G5:8 | A5:6 F#5:6 D5:4 | E5:4 F#5:12
       | E5:16 | -:8 B4:8 | G5:16 | -:8 E5:8 | D5:16 | -:8 B4:8 | A4:16 | -:8 D5:4 F#5:4`,
  write({ play, drum }) {
    tune(play, this.lead, 16, 0, { wave: 'phaser', volume: 0.24, attack: 0.03, decay: 0.8, sustain: 0.65, release: 0.25, vibrato: 0.006, echo: 0.5 });
    this.chords.forEach((name, bar) => {
      const at = bar * 16;
      const part = Math.floor(bar / 8);
      const arp = { wave: 'pulse', volume: part === 1 ? 0.07 : 0.085, decay: 0.09, sustain: 0.2, echo: 0.35, cut: part === 3 ? 1800 : 3400 };
      const notes = voicing(name, bar % 2 ? 67 : 64, 5);
      const order = [0, 2, 4, 1, 3, 2, 4, 3];
      for (let s = 0; s < 16; s++) if (part !== 3 || s % 2 === 0) play(at + s, 1, notes[order[s % 8]], { ...arp, pan: s % 2 ? 0.45 : -0.45 });
      const low = bassNote(name, 33);
      const bass = { wave: 'phaser', volume: 0.38, attack: 0.01, decay: 0.4, sustain: 0.6, release: 0.1 };
      if (part === 0 || part === 3) play(at, 15, low, bass);
      else for (const [s, n, up] of [[0, 3, 0], [3, 3, 0], [6, 2, 12], [8, 3, 0], [11, 3, 0], [14, 2, 7]]) play(at + s, n, low + up, bass);
      // A quiet pad holds each pair of bars together.
      if (bar % 2 === 0) voicing(name, 55, 3).forEach((n, i) => play(at, 32, n, { wave: 'triangle', volume: 0.075, attack: 0.5, decay: 2, sustain: 0.8, release: 0.5, gate: 0.98, pan: -0.6 + i * 0.6 }));
      if (part === 3) return;
      for (const s of part === 0 ? [0, 8] : [0, 6, 8]) drum('kick', at + s, 0.38);
      if (part) for (const s of [4, 12]) drum('snare', at + s, 0.22, { echo: 0.2 });
      for (let s = 2; s < 16; s += 4) drum('hat', at + s, 0.36, { pan: 0.3 });
      if (part) for (let s = 0; s < 16; s += 4) drum('hat', at + s + 3, 0.16, { pan: -0.3 });
    });
  },
};

// A little toy-box waltz, in G.
const pocketWaltz = {
  id: 'pocket-waltz',
  step: bpm(138), barSteps: 12, bars: 48, echoSteps: 4, echoBack: 0.35, tone: 6000,
  chords: each(`G Bm C G Am D7 G D7 G B7 Em G7 C Cm D7 G
                Em Am D G C Am B7 B7 C D Bm Em Am A7 D D7
                G Bm C G Am D7 G D7 G B7 Em G7 C Cm D7 G`),
  first: `D5:4 B5:4 A5:4 | F#5:8 D5:4 | E5:4 G5:4 C5:4 | D5:8 -:4 | C5:4 E5:4 A5:4 | F#5:6 E5:2 D5:4 | B4:4 D5:4 G5:4 | A5:8 -:4
        | B5:4 D5:4 G5:4 | F#5:6 D#5:2 B4:4 | G5:4 B5:4 E5:4 | F5:8 D5:4 | E5:4 G5:4 C6:4 | D#5:6 G5:2 C6:4 | A5:4 F#5:4 D5:4 | G5:8 -:4`,
  second: `E5:2 F#5:2 G5:4 B5:4 | A5:8 E5:4 | D5:2 E5:2 F#5:4 A5:4 | G5:8 D5:4 | C5:2 D5:2 E5:4 G5:4 | E5:8 C5:4 | D#5:4 F#5:4 A5:4 | B5:8 -:4
         | G5:4 E5:4 C5:4 | A5:4 F#5:4 D5:4 | B5:4 F#5:4 D5:4 | G5:8 E5:4 | C5:4 E5:4 A5:4 | C#5:4 E5:4 G5:4 | F#5:8 A5:4 | C6:4 A5:4 F#5:4`,
  get lead() { return `${this.first}|${this.second}|${this.first}`; },
  write({ play, drum }) {
    const bell = { wave: 'organ', volume: 0.27, decay: 0.35, sustain: 0.4, release: 0.12, echo: 0.35, vibrato: 0.004 };
    tune(play, this.first, 12, 0, bell);
    tune(play, this.second, 12, 16, { ...bell, wave: 'pulse', volume: 0.17, cut: 4200, sustain: 0.55 });
    tune(play, this.first, 12, 32, bell);
    this.chords.forEach((name, bar) => {
      const at = bar * 12;
      const part = Math.floor(bar / 16);
      const low = bassNote(name, 38);
      const fifth = chord(name).tones.includes((low + 7) % 12) && low + 7 < 54 ? low + 7 : low;
      play(at, 4, bar % 2 ? fifth : low, { wave: 'triangle', volume: 0.44, decay: 0.3, sustain: 0.5, release: 0.08 });
      const notes = voicing(name, 59, 3);
      for (const s of [4, 8]) notes.forEach((n, i) => play(at + s, 2.5, n, { wave: 'tilted', volume: 0.06, decay: 0.1, sustain: 0.3, cut: 2400, pan: -0.4 + i * 0.2, echo: 0.1 }));
      // The last time round, small high notes run underneath the tune.
      if (part === 2) [0, 1, 2, 3, 2, 1].forEach((n, i) => play(at + i * 2, 2, voicing(name, 71, 4)[n], { wave: 'square', volume: 0.036, decay: 0.08, sustain: 0.25, cut: 3200, pan: 0.5, echo: 0.3 }));
      drum('kick', at, 0.34);
      for (const s of [4, 8]) drum(part === 1 ? 'snare' : 'hat', at + s, part === 1 ? 0.13 : 0.42, { pan: 0.2 });
      if (part === 2) drum('hat', at + 10, 0.2, { pan: 0.2 });
      if (bar % 4 === 3) drum('tick', at + 8, 0.45, { pan: -0.3, echo: 0.3 });
    });
  },
};

const SONGS = [cartridgeClub, nightShelf, starPort, pocketWaltz];

// ---- Files ----------------------------------------------------------------------------------
function wav(channels, gain, pad) {
  const length = channels[0].length;
  const total = length + pad * 2;
  const data = Buffer.alloc(44 + total * 4);
  data.write('RIFF', 0); data.writeUInt32LE(36 + total * 4, 4); data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(2, 22);
  data.writeUInt32LE(RATE, 24); data.writeUInt32LE(RATE * 4, 28); data.writeUInt16LE(4, 32); data.writeUInt16LE(16, 34);
  data.write('data', 36); data.writeUInt32LE(total * 4, 40);
  for (let i = 0; i < total; i++) {
    for (let c = 0; c < 2; c++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, channels[c][(i - pad + length) % length] * gain)) * 32767), 44 + i * 4 + c * 2);
  }
  return data;
}

function loudness(file) {
  const { stderr } = require('node:child_process').spawnSync('ffmpeg', ['-hide_banner', '-i', file, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' });
  return Number(stderr.match(/Integrated loudness:\s+I:\s+(-?[\d.]+) LUFS/)[1]);
}

function main() {
  const out = path.join(__dirname, '..', 'src', 'renderer', 'music');
  const copies = process.argv[2];
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'launcher-music-'));
  fs.mkdirSync(out, { recursive: true });
  if (copies) fs.mkdirSync(copies, { recursive: true });
  for (const song of SONGS) {
    if (song.chords.length !== song.bars || song.lead.split('|').length !== song.bars) throw new Error(`${song.id}: the bars do not add up`);
    const channels = render(song);
    const file = path.join(temp, `${song.id}.wav`);
    let peak = 0;
    for (const c of channels) for (const v of c) peak = Math.max(peak, Math.abs(v));
    const start = 0.5 / peak;
    fs.writeFileSync(file, wav(channels, start, 0));
    const gain = Math.min(start * 10 ** ((LOUDNESS - loudness(file)) / 20), 0.89 / peak);
    fs.writeFileSync(file, wav(channels, gain, PAD));
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-c:a', 'libvorbis', '-q:a', '4', '-map_metadata', '-1', path.join(out, `${song.id}.ogg`)]);
    if (copies) fs.writeFileSync(path.join(copies, `${song.id}.wav`), wav(channels, gain, 0));
    console.log(`${song.id}: ${channels[0].length} samples, ${(channels[0].length / RATE).toFixed(2)} s, peak ${(20 * Math.log10(peak * gain)).toFixed(1)} dB`);
  }
  fs.rmSync(temp, { recursive: true, force: true });
}

if (require.main === module) main();
module.exports = { SONGS, melody, chord };
