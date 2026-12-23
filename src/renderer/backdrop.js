'use strict';
// A dithered wall behind the cartridges. It takes one colour from the label of the
// selected cartridge, and that colour floods upward when the game is powered on.
const Backdrop = (() => {
  // Only the PICO-8 colours that stay behind light text and grey plastic.
  const TINTS = {
    '#7e2553': [[126, 37, 83], [255, 0, 77], [255, 119, 168]],
    '#008751': [[0, 135, 81], [0, 228, 54]],
    '#ab5236': [[171, 82, 54], [255, 163, 0], [255, 204, 170], [255, 236, 39]],
    '#065ab5': [[29, 43, 83], [41, 173, 255]],
    '#83769c': [[131, 118, 156]],
  };
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const canvas = document.getElementById('backdrop');
  const ctx = canvas.getContext('2d');
  let tint = '#065ab5';
  let flood = 0;
  let frame = 0;

  // Any colour CSS knows, so theme makers can write #fff or a name.
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (css, fallback = '#000') => {
    probe.fillStyle = fallback;
    probe.fillStyle = css.trim();
    probe.fillRect(0, 0, 1, 1);
    return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3);
  };

  // Small pictures a theme can put on the wall, drawn on the same grid of cells.
  const PATTERNS = {
    stars(w, h) {
      const next = random(7);
      for (let i = 0; i < (w * h) / 260; i++) {
        const y = Math.floor(next() ** 1.6 * h * 0.8);
        ctx.fillRect(Math.floor(next() * w), y, 1, 1);
        if (i % 9 === 0) { // a few bright ones
          const x = Math.floor(next() * w);
          ctx.fillRect(x - 1, y, 3, 1);
          ctx.fillRect(x, y - 1, 1, 3);
        }
      }
    },
    clouds(w, h) {
      const next = random(5);
      for (let i = 0; i < 7; i++) {
        const x = Math.floor((i + next() * 0.7) / 7 * w);
        const y = Math.floor((0.12 + next() * 0.42) * h);
        const size = Math.floor(w * (0.035 + next() * 0.045));
        ctx.fillRect(x, y, size * 2, 4);
        ctx.fillRect(x + 3, y - 3, Math.floor(size * 1.3), 3);
        ctx.fillRect(x + Math.floor(size * 0.5), y - 6, Math.floor(size * 0.6), 3);
      }
    },
    dots(w, h) {
      for (let y = 3; y < h; y += 6) for (let x = 3 + (y % 12 === 3 ? 0 : 3); x < w; x += 6) ctx.fillRect(x, y, 1, 1);
    },
    lines(w, h) {
      for (let y = 0; y < h; y += 3) ctx.fillRect(0, y, w, 1);
    },
  };

  // The same "random" numbers every time, so stars stay put when the wall is redrawn.
  function random(seed) {
    let n = seed;
    return () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
  }

  function draw() {
    const u = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--u')) || 2;
    const cell = u * 2;
    const w = Math.ceil(canvas.clientWidth / cell);
    const h = Math.ceil(canvas.clientHeight / cell);
    if (!w || !h) return;
    canvas.width = w;
    canvas.height = h;
    const style = getComputedStyle(document.documentElement);
    const mid = rgb(style.getPropertyValue('--room-mid'));
    const read = (name) => style.getPropertyValue(name).trim();
    const share = Math.min(1, Math.max(0, parseFloat(read('--room-tint')) || 0));
    const low = read('--room-low') ? rgb(read('--room-low')) : mid;
    const stops = [rgb(read('--room')), mid, rgb(tint).map((c, i) => Math.round(c * share + low[i] * (1 - share)))];
    const image = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) {
      const level = Math.min(1.999, Math.max(0, (y / h) * 1.9 - 0.1 + flood * 1.4));
      const band = Math.floor(level);
      for (let x = 0; x < w; x++) {
        const threshold = (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
        const c = stops[band + (level - band > threshold ? 1 : 0)];
        const p = (y * w + x) * 4;
        image.data[p] = c[0];
        image.data[p + 1] = c[1];
        image.data[p + 2] = c[2];
        image.data[p + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    ctx.fillStyle = '#fff';
    ctx.fillStyle = read('--room-detail');
    PATTERNS[read('--room-pattern')]?.(w, h);
  }

  function tintOf(img) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 16, 24, 128, 128, 0, 0, 128, 128);
    const data = g.getImageData(0, 0, 128, 128).data;
    const score = {};
    for (let p = 0; p < data.length; p += 16) {
      const [r, gr, b] = [data[p], data[p + 1], data[p + 2]];
      const vivid = Math.max(r, gr, b) - Math.min(r, gr, b);
      if (vivid < 40) continue;
      let best = null;
      let near = Infinity;
      for (const [name, samples] of Object.entries(TINTS)) {
        for (const s of samples) {
          const d = (s[0] - r) ** 2 + (s[1] - gr) ** 2 + (s[2] - b) ** 2;
          if (d < near) { near = d; best = name; }
        }
      }
      score[best] = (score[best] || 0) + vivid;
    }
    return Object.entries(score).sort((a, b) => b[1] - a[1])[0]?.[0] || '#065ab5';
  }

  return {
    draw,
    setTint(img) {
      let next = '#065ab5';
      try { next = tintOf(img); } catch { /* unreadable picture: keep the default */ }
      if (next !== tint) { tint = next; draw(); }
    },
    // Moves in visible steps, like a palette fade.
    floodTo(target, length = 420) {
      cancelAnimationFrame(frame);
      const from = flood;
      const start = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - start) / length);
        const next = from + (target - from) * (Math.round(t * 8) / 8);
        if (next !== flood) { flood = next; draw(); }
        if (t < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    },
  };
})();
