'use strict';
// The launcher's background music. The tunes are made by build/compose-music.js, which prints
// the length of each loop. It fades out while a game, SPLORE or another window is in front,
// and carries on from the same place afterwards.
const Music = (() => {
  const RATE = 44100;
  const PAD = 4410;         // each file repeats this much of its loop at both ends
  const VOLUME = 0.5;       // under the launcher's own sounds
  const FADE = 0.7;         // seconds
  const PASSES = 2;         // times through a track before "Play all" moves on
  const TRACKS = [
    { id: 'cartridge-club', name: 'Cartridge Club', description: 'Bright and bouncy.', samples: 2971136 },
    { id: 'night-shelf', name: 'Night Shelf', description: 'Slow and sleepy.', samples: 3256704 },
    { id: 'star-port', name: 'Star Port', description: 'Drifting through space.', samples: 3256832 },
    { id: 'pocket-waltz', name: 'Pocket Waltz', description: 'A little toy-box waltz.', samples: 2760768 },
  ];

  let ctx = null;
  let out = null;
  let choice = null;        // 'all', a track's id, or null for off
  let playing = null;       // { source, gain }
  let turn = 0;             // goes up with every change, so a slow load cannot start an old track
  let sleeping = 0;
  const holds = new Set();  // what needs quiet right now

  function ready() {
    if (ctx) return;
    ctx = new AudioContext({ sampleRate: RATE });
    out = ctx.createGain();
    out.gain.value = 0;
    out.connect(ctx.destination);
  }

  function fade(param, to, seconds) {
    const now = ctx.currentTime;
    param.cancelScheduledValues(now);
    param.setValueAtTime(param.value, now);
    param.linearRampToValueAtTime(to, now + seconds);
  }

  // Loud or quiet, whichever is wanted now. Once quiet, everything stops, so it uses no power.
  function update() {
    if (!ctx) return;
    clearTimeout(sleeping);
    if (choice && !holds.size && document.hasFocus()) {
      ctx.resume();
      fade(out.gain, VOLUME, FADE);
    } else {
      fade(out.gain, 0, FADE);
      sleeping = setTimeout(() => ctx.suspend(), FADE * 1000 + 100);
    }
  }

  function drop() {
    if (!playing) return;
    const { source, gain } = playing;
    playing = null;
    source.onended = null;
    fade(gain.gain, 0, 0.25);
    source.stop(ctx.currentTime + 0.3);
  }

  async function play(track) {
    const mine = ++turn;
    drop();
    let buffer;
    try {
      buffer = await ctx.decodeAudioData(await (await fetch(`music/${track.id}.ogg`)).arrayBuffer());
    } catch (error) {
      console.error(`The music ${track.id} could not be played.`, error);
      return;
    }
    if (mine !== turn) return;
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    const length = track.samples / RATE;
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = PAD / 2 / RATE;
    source.loopEnd = source.loopStart + length;
    source.connect(gain).connect(out);
    source.start(0, PAD / RATE);
    playing = { source, gain };
    if (choice !== 'all') return;
    // These times are on the music's own clock, which stops while it is quiet.
    const end = ctx.currentTime + PASSES * length;
    gain.gain.setValueAtTime(1, end - 3);
    gain.gain.linearRampToValueAtTime(0, end);
    source.stop(end);
    source.onended = () => { playing = null; play(TRACKS[(TRACKS.indexOf(track) + 1) % TRACKS.length]); };
  }

  addEventListener('focus', update);
  addEventListener('blur', update);
  window.store.onChanged(({ sploreOpen }) => { if (!sploreOpen) hold('splore', false); });

  function hold(reason, on) {
    if (on === holds.has(reason)) return;
    if (on) holds.add(reason);
    else holds.delete(reason);
    update();
  }

  return {
    TRACKS,
    hold,
    choose(next) {
      if (next === choice) return;
      choice = next;
      if (choice) {
        ready();
        play(TRACKS.find((t) => t.id === choice) || TRACKS[Math.floor(Math.random() * TRACKS.length)]);
      } else {
        turn++;
      }
      update();
    },
    // For tests.
    get now() { return { choice, state: ctx?.state, level: out?.gain.value, playing: Boolean(playing), holds: [...holds] }; },
    get output() { return out; },
  };
})();
