'use strict';
// Draws every built-in overlay in three screen shapes into src/effects/overlays.
// Usage: node native/draw-overlays.js [path to a Chromium program]
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const OUT = path.join(__dirname, '..', 'src', 'effects', 'overlays');
const SCALE = 4 / 3; // 1920x1080 drawings are saved at 2560x1440
const SHAPES = { '4x3': [1440, 1080], '16x9': [1920, 1080], '16x10': [1920, 1200] };

const random = (seed) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};
const range = (n) => [...Array(n).keys()];
const rect = (x, y, w, h, fill, r = 0, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${more}/>`;
const circle = (x, y, r, fill, more = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${more}/>`;
const gradient = (id, stops, dir = 'x1="0" y1="0" x2="0" y2="1"') =>
  `<linearGradient id="${id}" ${dir}>${stops.map(([at, c]) => `<stop offset="${at}" stop-color="${c}"/>`).join('')}</linearGradient>`;
// Rings around the opening, from the outside in: [distance, colour, corner].
const frame = ({ x, y, s }, rings) => rings.map(([d, c, r]) => rect(x - d, y - d, s + 2 * d, s + 2 * d, c, r)).join('');

const styles = {
  stripes: {
    name: 'Night stripes', description: 'Purple stripes with a pink edge.',
    draw: ({ W, H, x, y, s }) => rect(0, 0, W, H, '#261e3a')
      + range(Math.ceil((W + H) / 48)).map((i) => `<path d="M${i * 48} 0L${i * 48 - H} ${H}" stroke="#342a4e" stroke-width="10"/>`).join('')
      + rect(x - 34, y - 34, s + 68, s + 68, '#14121a', 36, 'stroke="#ff77a8" stroke-width="4"'),
  },
  dark: {
    name: 'Dark room', description: 'A plain dark frame with a bigger picture.', size: 1024, corner: 10,
    draw: (a) => `<defs><radialGradient id="g" r="0.75"><stop offset="0.45" stop-color="#23232b"/><stop offset="1" stop-color="#08080b"/></radialGradient></defs>`
      + rect(0, 0, a.W, a.H, 'url(#g)') + frame(a, [[18, '#000000', 24], [15, '#2c2c36', 22], [12, '#101014', 20]]),
  },
  arcade: {
    name: 'Arcade cabinet', description: 'Painted side panels, a lit sign and coin slots.',
    draw: (a) => {
      const { W, H, x, y, s } = a;
      const side = (flip) => {
        const w = x - 62;
        const bands = ['#7e2553', '#ff004d', '#ffa300', '#ffec27'];
        const art = rect(0, 0, w, H, 'url(#side)')
          + bands.map((c, i) => `<path d="M0 ${H * 0.44 + i * 46}L${w} ${H * 0.2 + i * 46}v46L0 ${H * 0.44 + (i + 1) * 46}z" fill="${c}"/>`).join('')
          + bands.map((c, i) => `<path d="M0 ${H * 0.95 + i * 26}L${w} ${H * 0.71 + i * 26}v26L0 ${H * 0.95 + (i + 1) * 26}z" fill="${c}" opacity="0.75"/>`).join('')
          + rect(w - 14, 0, 14, H, '#0b0b12') + rect(w - 18, 0, 4, H, '#83769c');
        return flip ? `<g transform="translate(${W} 0) scale(-1 1)">${art}</g>` : art;
      };
      const top = Math.max(10, y - 80);
      return `<defs>${gradient('side', [[0, '#1d2b53'], [1, '#111a35']])}${gradient('sign', [[0, '#fff1a8'], [1, '#ffa300']])}</defs>`
        + rect(0, 0, W, H, '#14141c') + side(false) + side(true)
        + rect(x + 60, top, s - 120, 50, 'url(#sign)', 8, 'stroke="#5f574f" stroke-width="4"')
        + `<text x="${W / 2}" y="${top + 37}" font-family="Departure" font-size="33" letter-spacing="10" text-anchor="middle" fill="#7e2553">PLAY ONE MORE</text>`
        + [-1, 1].map((d) => rect(W / 2 + d * 90 - 45, y + s + 36, 90, 44, '#23232e', 6, 'stroke="#5f574f" stroke-width="3"')
          + rect(W / 2 + d * 90 - 3, y + s + 44, 6, 28, '#ff004d', 3)).join('')
        + frame(a, [[26, '#050508', 26], [22, '#1c1c26', 24]]);
    },
  },
  handheld: {
    name: 'Handheld', description: 'A pocket console with a pad and two buttons.',
    draw: (a) => {
      const { W, H, x, y, s } = a;
      const l = x / 2 - 12, r = W - x / 2 + 12, m = H * 0.44, k = Math.min(1, x / 400);
      const pad = (dx, dy, c) => rect(l - 105 * k + dx, m - 36 * k + dy, 210 * k, 72 * k, c, 12 * k) + rect(l - 36 * k + dx, m - 105 * k + dy, 72 * k, 210 * k, c, 12 * k);
      const button = (bx, by, t) => circle(bx, by + 8, 56 * k, '#2b6f75') + circle(bx, by, 56 * k, '#ff5d8f') + circle(bx, by - 5, 47 * k, '#ff77a8')
        + `<text x="${bx}" y="${by + 9 * k}" font-family="Departure" font-size="${44 * k}" text-anchor="middle" fill="#b8386a">${t}</text>`;
      return `<defs>${gradient('b', [[0, '#7fd6d2'], [1, '#4fa9ab']])}</defs>` + rect(0, 0, W, H, '#2b6f75')
        + rect(8, 8, W - 16, H - 16, 'url(#b)', 90) + pad(0, 8, '#2b6f75') + pad(0, 0, '#2f3340') + circle(l, m, 22 * k, '#262934')
        + button(r - 52 * k, m + 58 * k, 'o') + button(r + 52 * k, m - 58 * k, 'x')
        + range(5).map((i) => rect(r - 80 * k + i * 36 * k, H * 0.78, 14 * k, 130 * k, '#2b6f75', 7 * k)).join('')
        + [0, 1].map((i) => rect(l - 78 * k + i * 86 * k, H * 0.82, 70 * k, 22 * k, '#2f3340', 11 * k)).join('')
        + frame(a, [[40, '#2b6f75', 46], [37, '#2f3340', 44], [6, '#16181f', 16]]) + circle(x - 20, y + 60, 7, '#ff004d');
    },
  },
  television: {
    name: 'Living room TV', description: 'A wooden set with dials and a speaker.',
    draw: (a) => {
      const { W, H, x, y, s } = a, rnd = random(7);
      const px = x + s + 62, pw = W - px - 34, cx = px + pw / 2, r = Math.min(62, pw * 0.3);
      const grain = range(90).map(() => {
        const gy = rnd() * H, b = (rnd() - 0.5) * 34;
        return `<path d="M0 ${gy}C${W * 0.3} ${gy + b} ${W * 0.7} ${gy - b} ${W} ${gy + b / 2}" stroke="${rnd() > 0.5 ? '#5a331c' : '#8a5530'}" stroke-width="${1 + rnd() * 4}" fill="none" opacity="0.45"/>`;
      }).join('');
      const dial = (dy, turn) => circle(cx, dy + 6, r + 8, '#15100c') + circle(cx, dy, r + 6, '#b9a58a') + circle(cx, dy, r, '#2a231d')
        + `<g transform="rotate(${turn} ${cx} ${dy})">${rect(cx - 5, dy - r + 6, 10, r * 0.8, '#fff1e8', 5)}</g>`
        + range(12).map((i) => `<g transform="rotate(${i * 30} ${cx} ${dy})">${rect(cx - 2, dy - r - 22, 4, 10, '#e8d3b0')}</g>`).join('');
      return `<defs>${gradient('w', [[0, '#7c4a29'], [1, '#5f361d']])}</defs>` + rect(0, 0, W, H, 'url(#w)') + grain
        + rect(px, 60, pw, H - 120, '#3a2c22', 22, 'stroke="#b9a58a" stroke-width="4"') + dial(H * 0.2, 40) + dial(H * 0.42, -70)
        + range(12).map((i) => rect(px + 28, H * 0.6 + i * 26, pw - 56, 10, '#17110d', 5)).join('')
        + frame(a, [[48, '#b9a58a', 66], [44, '#1b1613', 62], [18, '#0c0a09', 40]]);
    }, corner: 34,
  },
  computer: {
    name: 'Home computer', description: 'A beige desktop monitor with a disk drive.',
    draw: (a) => {
      const { W, H, x, y, s } = a, w = x - 110;
      const px = x + s + 70, pw = W - px - 40;
      return `<defs>${gradient('b', [[0, '#e4dcc4'], [1, '#c5bb9e']])}</defs>` + rect(0, 0, W, H, '#8f866d') + rect(10, 10, W - 20, H - 20, 'url(#b)', 30)
        + range(17).map((i) => rect(40, H * 0.18 + i * 42, w, 16, '#9c9378', 8) + rect(40, H * 0.18 + i * 42, w, 5, '#7d745c', 3)).join('')
        + [0, 1].map((i) => {
          const dy = H * 0.18 + i * 150;
          return rect(px, dy, pw, 116, '#b5ab8d', 8, 'stroke="#8f866d" stroke-width="3"') + rect(px + 16, dy + 48, pw - 32, 14, '#2a2822', 4)
            + rect(px + pw / 2 - 26, dy + 40, 52, 30, '#8f866d', 6) + rect(px + 18, dy + 88, 20, 9, i ? '#6a624e' : '#ff004d', 2);
        }).join('')
        + range(4).map((i) => rect(px, H * 0.56 + i * 24, pw, 10, '#9c9378', 5)).join('')
        + ['#ff004d', '#ffa300', '#ffec27', '#00e436', '#29adff'].map((c, i) => rect(px + i * 22, H * 0.8, 22, 34, c)).join('')
        + circle(px + pw - 24, H * 0.8 + 17, 22, '#8f866d') + circle(px + pw - 24, H * 0.8 + 15, 18, '#d8cfb4') + circle(px + pw - 24, H * 0.8 + 15, 5, '#00e436')
        + frame(a, [[52, '#9c9378', 44], [48, '#d2c8ab', 42], [26, '#4a4538', 32], [22, '#1c1a16', 28]]);
    }, corner: 24,
  },
  space: {
    name: 'Deep space', description: 'Stars and planets around a thin blue frame.',
    draw: (a) => {
      const { W, H, x, s } = a, rnd = random(42), k = Math.min(1, x / 400);
      const star = () => {
        const z = rnd() > 0.88 ? 6 : 3;
        return rect(Math.round(rnd() * W / 3) * 3, Math.round(rnd() * H / 3) * 3, z, z, ['#fff1e8', '#c2c3c7', '#29adff', '#ffccaa'][Math.floor(rnd() * 4)], 0, `opacity="${(0.35 + rnd() * 0.65).toFixed(2)}"`);
      };
      const lx = x / 2 - 16, rx = W - x / 2 + 16;
      return `<defs>${gradient('s', [[0, '#0b0f26'], [0.6, '#171338'], [1, '#2a1740']])}${gradient('p', [[0, '#ffa300'], [1, '#ab5236']], '')}
        <clipPath id="c"><circle cx="${lx}" cy="${H * 0.68}" r="${140 * k}"/></clipPath></defs>` + rect(0, 0, W, H, 'url(#s)') + range(420).map(star).join('')
        + circle(lx, H * 0.68, 140 * k, 'url(#p)') + `<g clip-path="url(#c)">${range(5).map((i) => rect(lx - 160 * k, H * 0.68 - 110 * k + i * 52 * k, 320 * k, 18 * k, '#7e2553', 0, 'opacity="0.45"')).join('')}${circle(lx + 70 * k, H * 0.68 + 40 * k, 170 * k, 'none', `stroke="#1d1030" stroke-width="${70 * k}" opacity="0.35"`)}</g>`
        + `<g transform="rotate(-18 ${rx} ${H * 0.3})"><ellipse cx="${rx}" cy="${H * 0.3}" rx="${165 * k}" ry="${34 * k}" fill="none" stroke="#83769c" stroke-width="${12 * k}"/>${circle(rx, H * 0.3, 84 * k, '#29adff')}<path d="M${rx - 165 * k} ${H * 0.3}a${165 * k} ${34 * k} 0 0 0 ${330 * k} 0" fill="none" stroke="#c2c3c7" stroke-width="${12 * k}"/></g>`
        + circle(rx - 40 * k, H * 0.8, 38 * k, '#c2c3c7') + circle(rx - 52 * k, H * 0.79, 9 * k, '#83769c') + circle(rx - 30 * k, H * 0.815, 6 * k, '#83769c')
        + frame(a, [[24, '#29adff', 30], [20, '#0b0f26', 27]]);
    },
  },
  meadow: {
    name: 'Night meadow', description: 'A pixel landscape under the moon.',
    draw: (a) => {
      const { W, H, x } = a, rnd = random(11), u = 8, cols = Math.ceil(W / u);
      let out = ['#1d2b53', '#22315f', '#2b3a70', '#3d4a86', '#575f9b'].map((c, i) => rect(0, (H * i) / 7, W, H, c)).join('');
      out += range(90).map(() => rect(Math.floor(rnd() * cols) * u, Math.floor((rnd() * H * 0.5) / u) * u, u / 2, u / 2, '#fff1e8', 0, `opacity="${(0.3 + rnd() * 0.7).toFixed(2)}"`)).join('');
      const disc = (cx, cy, r, c) => range(2 * r + 1).map((i) => {
        const half = Math.round(Math.sqrt(r * r - (i - r) ** 2 + r * 0.6));
        return rect(cx - half * u, cy + (i - r) * u, half * 2 * u, u, c);
      }).join('');
      const mx = Math.round(x / 2 / u) * u, my = Math.round((H * 0.2) / u) * u;
      out += disc(mx, my, 9, '#fff1e8') + disc(mx - 24, my - 16, 2, '#c2c3c7') + disc(mx + 24, my + 24, 1, '#c2c3c7');
      const hill = (base, amp, len, off, c) => range(cols).map((i) => {
        const hy = Math.round((H * base - amp * (Math.sin(i / len + off) + 0.4 * Math.sin(i / (len * 0.37) + off * 3))) / u) * u;
        return rect(i * u, hy, u, H - hy, c);
      }).join('');
      out += hill(0.62, 56, 19, 1, '#31446f') + hill(0.72, 48, 14, 4, '#125359') + hill(0.83, 36, 17, 2, '#008751') + hill(0.94, 16, 11, 5, '#00b04a');
      const tree = (tx, ty, n) => rect(tx - u, ty, 2 * u, 5 * u, '#5f3a2a') + range(n).map((i) => rect(tx - (Math.floor(i / 1.6) + 1) * u, ty - (n - i) * u, (Math.floor(i / 1.6) + 1) * 2 * u, u, i % 4 === 3 ? '#0b3d3a' : '#0f5a4a')).join('');
      const span = x - 60;
      for (const side of [0, W - span]) for (const [fx, fy, n] of [[0.2, 0.8, 20], [0.55, 0.86, 26], [0.86, 0.79, 16]]) out += tree(Math.round((side + span * fx) / u) * u, Math.round((H * fy) / u) * u, n);
      out += range(70).map(() => rect(Math.floor(rnd() * cols) * u, Math.floor((H * (0.95 + rnd() * 0.05)) / u) * u, u, u, ['#ffec27', '#ff77a8', '#fff1e8'][Math.floor(rnd() * 3)])).join('');
      return out + frame(a, [[24, '#1d2b53', 8], [16, '#fff1e8', 4], [8, '#1d2b53', 0]]);
    }, corner: 0,
  },
};

async function main() {
  const browser = await chromium.launch({ executablePath: process.argv[2] || undefined });
  const font = fs.readFileSync(path.join(__dirname, '..', 'src', 'renderer', 'fonts', 'departure-mono.woff2')).toString('base64');
  for (const [id, style] of Object.entries(styles)) {
    const folder = path.join(OUT, id);
    fs.mkdirSync(folder, { recursive: true });
    const screens = {};
    for (const [shape, [W, H]] of Object.entries(SHAPES)) {
      const s = style.size || 896, x = (W - s) / 2, y = (H - s) / 2;
      const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: SCALE });
      await page.setContent(`<style>@font-face{font-family:Departure;src:url(data:font/woff2;base64,${font})}body{margin:0;background:transparent}svg{display:block}</style>
        <svg width="${W}" height="${H}"><defs><mask id="hole"><rect width="${W}" height="${H}" fill="#fff"/>${rect(x, y, s, s, '#000', style.corner ?? 14)}</mask></defs>
        <g mask="url(#hole)">${style.draw({ W, H, x, y, s })}</g></svg>`);
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: path.join(folder, `${shape}.png`), omitBackground: true });
      await page.close();
      screens[shape] = { x: x / W, y: y / H, w: s / W, h: s / H };
    }
    fs.writeFileSync(path.join(folder, 'overlay.json'), `${JSON.stringify({ name: style.name, description: style.description, screens }, null, 2)}\n`);
  }
  await browser.close();
}

main();
