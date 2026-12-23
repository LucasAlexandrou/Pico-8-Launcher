'use strict';
// Small JSON settings file. Plain Node, no Electron: call load(file) once first.
const fs = require('node:fs');
const path = require('node:path');

const DEFAULTS = { pico8Path: null, theme: 'midnight', sound: true, music: 'all', lastCart: null, shader: 'crt', overlay: 'stripes', windowed: false };
let file = null;
let values = { ...DEFAULTS };

function load(settingsFile) {
  file = settingsFile;
  try {
    values = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(file, 'utf8')) };
  } catch {
    values = { ...DEFAULTS };
  }
}

const get = (key) => values[key];

function set(key, value) {
  values[key] = value;
  if (!file) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(values, null, 2));
  fs.renameSync(`${file}.tmp`, file);
}

module.exports = { load, get, set };
