'use strict';
// Every sound is made here from noise and simple waves, so there are no audio files.
const Sound = (() => {
  let ctx = null;
  let out = null;
  let enabled = true;

  function ready() {
    if (!enabled) return false;
    if (!ctx) {
      ctx = new AudioContext();
      out = ctx.createGain();
      out.gain.value = 0.5;
      out.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return true;
  }

  function envelope(t, peak, length) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + length);
    g.connect(out);
    return g;
  }

  function noise(delay, length, peak, type, frequency, q = 1) {
    const t = ctx.currentTime + delay;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    source.connect(filter).connect(envelope(t, peak, length));
    source.start(t);
  }

  function tone(delay, length, peak, type, from, to = from) {
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + length);
    osc.connect(envelope(t, peak, length));
    osc.start(t);
    osc.stop(t + length);
  }

  const sounds = {
    browse() { noise(0, 0.03, 0.35, 'bandpass', 2600, 2); tone(0, 0.03, 0.12, 'square', 320, 220); },
    stop() { tone(0, 0.07, 0.25, 'triangle', 120, 80); },
    slide() { noise(0, 0.3, 0.16, 'bandpass', 1400, 0.8); },
    clunk() {
      noise(0, 0.018, 0.9, 'highpass', 2400);
      noise(0, 0.09, 0.8, 'lowpass', 900);
      tone(0, 0.16, 0.9, 'sine', 150, 48);
      noise(0.055, 0.02, 0.4, 'bandpass', 3200, 3);
    },
    power() { [523, 784, 1047].forEach((f, i) => tone(0.09 * i, 0.12, 0.12, 'square', f)); },
    eject() { noise(0, 0.03, 0.7, 'highpass', 1800); tone(0, 0.09, 0.5, 'sine', 80, 170); noise(0.04, 0.18, 0.12, 'bandpass', 1800, 0.8); },
  };

  return {
    play(name) { if (ready()) sounds[name](); },
    set enabled(value) { enabled = value; },
    get enabled() { return enabled; },
  };
})();
