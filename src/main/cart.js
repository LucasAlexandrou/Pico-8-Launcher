'use strict';
// Reads the title and author out of a .p8.png cartridge.
//
// A cartridge is a 160x205 picture with one byte of cart data hidden in the two
// lowest bits of each pixel's channels. The code starts at 0x4300, and by
// convention it opens with comments: "-- title", then "-- by author".
const zlib = require('node:zlib');

const WIDTH = 160;
const HEIGHT = 205;
const CODE_START = 0x4300;
const CODE_END = 0x8000;
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function decodePng(file) {
  if (!file.subarray(0, 8).equals(PNG_MAGIC)) throw new Error('not a PNG');
  const idat = [];
  let header = null;
  for (let p = 8; p + 8 <= file.length; ) {
    const length = file.readUInt32BE(p);
    const type = file.toString('latin1', p + 4, p + 8);
    const data = file.subarray(p + 8, p + 8 + length);
    if (type === 'IHDR') header = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    p += 12 + length;
  }
  if (!header || header.length < 13) throw new Error('no PNG header');
  const width = header.readUInt32BE(0);
  const height = header.readUInt32BE(4);
  if (width !== WIDTH || height !== HEIGHT) throw new Error('not cartridge sized');
  if (header[8] !== 8 || header[9] !== 6 || header[12] !== 0) throw new Error('not 8-bit RGBA');

  const stride = width * 4;
  const raw = zlib.inflateSync(Buffer.concat(idat), { maxOutputLength: (stride + 1) * height });
  if (raw.length !== (stride + 1) * height) throw new Error('picture is cut short');
  const px = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= 4 ? px[dst + i - 4] : 0;
      const b = y ? px[dst + i - stride] : 0;
      const c = i >= 4 && y ? px[dst + i - stride - 4] : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = b;
      else if (filter === 3) add = (a + b) >> 1;
      else if (filter === 4) {
        const pa = Math.abs(b - c);
        const pb = Math.abs(a - c);
        const pc = Math.abs(a + b - 2 * c);
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      px[dst + i] = raw[src + i] + add;
    }
  }
  return px;
}

function extractCartBytes(px) {
  const out = Buffer.alloc(CODE_END);
  for (let i = 0; i < CODE_END; i++) {
    const p = i * 4;
    out[i] = ((px[p + 3] & 3) << 6) | ((px[p] & 3) << 4) | ((px[p + 1] & 3) << 2) | (px[p + 2] & 3);
  }
  return out;
}

// The three ways PICO-8 has stored code over the years. Each stops at `limit`
// characters, because only the opening comments are needed.
function readPxa(code, limit) {
  const total = Math.min((code[4] << 8) | code[5], limit);
  const mtf = Array.from({ length: 256 }, (_, i) => i);
  const out = [];
  let pos = 8 * 8;
  const end = code.length * 8;
  const bit = () => {
    if (pos >= end) throw new Error('code is cut short');
    const v = (code[pos >> 3] >> (pos & 7)) & 1;
    pos++;
    return v;
  };
  const bits = (n) => {
    let v = 0;
    for (let i = 0; i < n; i++) v |= bit() << i;
    return v;
  };
  while (out.length < total) {
    if (bit()) {
      let extra = 0;
      while (bit()) extra++;
      const index = bits(4 + extra) + (((1 << extra) - 1) << 4);
      if (index > 255) throw new Error('bad code data');
      const [ch] = mtf.splice(index, 1);
      mtf.unshift(ch);
      out.push(ch);
    } else {
      const size = bit() ? (bit() ? 5 : 10) : 15;
      const offset = bits(size) + 1;
      if (size === 10 && offset === 1) {
        for (let ch = bits(8); ch; ch = bits(8)) out.push(ch);
      } else {
        let length = 3;
        let part;
        do { part = bits(3); length += part; } while (part === 7);
        for (let i = 0; i < length; i++) out.push(out[out.length - offset] ?? 0);
      }
    }
  }
  return out;
}

const OLD_TABLE = '\n 0123456789abcdefghijklmnopqrstuvwxyz!#%(){}[]<>+=/*:;.,~_';
function readOldCompressed(code, limit) {
  const total = Math.min((code[4] << 8) | code[5], limit);
  const out = [];
  for (let p = 8; out.length < total && p < code.length; p++) {
    const b = code[p];
    if (b === 0) out.push(code[++p]);
    else if (b < 0x3c) out.push(OLD_TABLE.charCodeAt(b - 1));
    else {
      const next = code[++p];
      const offset = (b - 0x3c) * 16 + (next & 15);
      const length = (next >> 4) + 2;
      for (let i = 0; i < length; i++) out.push(out[out.length - offset] ?? 0);
    }
  }
  return out;
}

function readCode(cart, limit = 512) {
  const code = cart.subarray(CODE_START, CODE_END);
  const magic = code.toString('latin1', 0, 4);
  let bytes;
  if (magic === '\0pxa') bytes = readPxa(code, limit);
  else if (magic === ':c:\0') bytes = readOldCompressed(code, limit);
  else {
    const end = code.indexOf(0);
    bytes = [...code.subarray(0, Math.min(end < 0 ? code.length : end, limit))];
  }
  return Buffer.from(bytes).toString('latin1');
}

// Drops PICO-8's picture characters, which have no match in ordinary text.
const clean = (s) => s.replace(/[^\x20-\x7e]/g, '').replace(/\s+/g, ' ').trim();

// Credits are the comments at the very top. The title is the first one, and the
// author is the first that says "by ..." or "game by ...", so "music by" is not it.
function parseCredits(code) {
  const comments = [];
  for (const line of code.split('\n')) {
    if (!line.trim()) continue;
    if (!/^\s*--(?!\[\[)/.test(line)) break;
    const text = clean(line.replace(/^\s*-+/, ''));
    if (text) comments.push(text);
  }
  const credit = /^(?:(?:a )?game |made |created |code )?by\b\s*:?\s*(.+)$/i;
  const by = comments.find((c) => credit.test(c));
  return {
    title: comments[0] && comments[0] !== by ? comments[0] : null,
    author: by ? by.match(credit)[1] : null,
  };
}

// "uppercasserole_slimeclimb-2.p8.png" -> "uppercasserole slimeclimb"
function titleFromFilename(name) {
  return name.replace(/\.p8\.png$/i, '').replace(/-\d+$/, '').replace(/[_-]+/g, ' ').trim() || name;
}

function readCart(file) {
  return parseCredits(readCode(extractCartBytes(decodePng(file))));
}

module.exports = { readCart, parseCredits, titleFromFilename };
