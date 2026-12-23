'use strict';
// Lists the shaders and overlays, and turns a chosen pair into launch options.
// Plain Node, no Electron import. The drawing is done by the helper library in
// src/effects/helper, which SDL2 loads into PICO-8. Its source is in native/.

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

// PICO-8 cannot read files inside Electron's archive, so use the unpacked copies.
const ROOT = path.join(__dirname, '..', 'effects').replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');

const SHAPES = { '4x3': 4 / 3, '16x9': 16 / 9, '16x10': 16 / 10 };
const PICO8_PIXELS = 128;

const DEFAULTS = { shader: 'crt', overlay: 'stripes' };

const SHADERS = [
  ['crt', 'CRT', 'Curved glass with scanlines.'],
  ['scanlines', 'Scanlines', 'A flat picture with gentle dark lines.'],
  ['arcade', 'Arcade monitor', 'More curve, and bright pixels glow.'],
  ['lcd', 'Handheld LCD', 'A fine grid around every pixel.'],
  ['pocket', 'Pocket green', 'Four shades of green.'],
  ['amber', 'Amber monitor', 'One warm colour, like an old terminal.'],
  ['tape', 'Worn tape', 'Drifting colours and a slight sway.'],
  ['smooth', 'Smooth edges', 'Rounds off stair-stepped diagonals.'],
];

const OVERLAYS = ['stripes', 'dark', 'arcade', 'handheld', 'television', 'computer', 'space', 'meadow'];

function readOverlay(id) {
  const folder = path.join(ROOT, 'overlays', id);
  const { name, description, screens } = JSON.parse(fs.readFileSync(path.join(folder, 'overlay.json'), 'utf8'));
  const images = Object.fromEntries(Object.keys(SHAPES).map((shape) => [shape, path.join(folder, `${shape}.png`)]));
  return { id, name, description, images, screens };
}

/** Everything the settings screen can offer. Turning one off is a null id. */
function listEffects() {
  return {
    shaders: SHADERS.map(([id, name, description]) => ({
      id, name, description, file: path.join(ROOT, 'shaders', `${id}.frag`),
    })),
    overlays: OVERLAYS.map(readOverlay),
  };
}

/** The overlay shape closest to a screen's own. */
function shapeFor({ width, height }) {
  const ratio = width / height;
  return Object.keys(SHAPES).reduce((best, shape) => (
    Math.abs(SHAPES[shape] - ratio) < Math.abs(SHAPES[best] - ratio) ? shape : best
  ));
}

// A Linux PICO-8 with SDL2 built in needs the system's SDL2 for the helper to
// use, and older ones crash without it. Checked once.
let linuxSdl;
function linuxHasSdl2() {
  if (linuxSdl === undefined) {
    linuxSdl = ['ldconfig', '/sbin/ldconfig', '/usr/sbin/ldconfig'].some((program) => {
      try {
        return execFileSync(program, ['-p'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).includes('libSDL2-2.0.so.0');
      } catch {
        return false;
      }
    });
  }
  return linuxSdl;
}

/** The helper for this computer, or null when effects cannot run on it. */
function findHelper(platform, arch) {
  let name = null;
  if (platform === 'win32') name = 'p8fx.dll';
  else if (platform === 'linux' && arch === 'x64' && linuxHasSdl2()) name = 'libp8fx.so';
  const file = name && path.join(ROOT, 'helper', name);
  return file && fs.existsSync(file) ? file : null;
}

function gameRect(width, height, opening) {
  if (opening) {
    return {
      x: Math.round(opening.x * width),
      y: Math.round(opening.y * height),
      w: Math.round(opening.w * width),
      h: Math.round(opening.h * height),
    };
  }
  // With no overlay, use the largest size that keeps every pixel the same.
  const fit = Math.min(width, height);
  const size = Math.floor(fit / PICO8_PIXELS) * PICO8_PIXELS || fit;
  return { x: Math.floor((width - size) / 2), y: Math.floor((height - size) / 2), w: size, h: size };
}

/**
 * Options for launchCart and launchSplore.
 *   shader, overlay: ids from listEffects, or null for off
 *   display: { width, height } of the screen as PICO-8 sees it
 *   windowed: true for a window instead of the whole screen
 *   logFile: where the helper writes what it did, for troubleshooting
 * Returns {} when both are off or effects cannot run, so PICO-8 starts plain.
 */
function effectOptions({
  shader = null, overlay = null, display, windowed = false, logFile,
  platform = process.platform, arch = process.arch,
} = {}) {
  const chosenShader = SHADERS.some(([id]) => id === shader) ? path.join(ROOT, 'shaders', `${shader}.frag`) : null;
  const chosenOverlay = OVERLAYS.includes(overlay) ? readOverlay(overlay) : null;
  if ((!chosenShader && !chosenOverlay) || !(display?.width > 0 && display?.height > 0)) return {};
  const helper = findHelper(platform, arch);
  if (!helper) return {};

  const scale = windowed ? 2 / 3 : 1;
  const width = Math.round(display.width * scale);
  const height = Math.round(display.height * scale);
  const shape = shapeFor({ width, height });

  const env = {
    SDL_DYNAMIC_API: helper,
    SDL_RENDER_DRIVER: 'opengl',
    P8FX_DESIGN: `${width}x${height}`,
  };
  if (chosenShader) env.P8FX_SHADER = chosenShader;
  if (chosenOverlay) env.P8FX_OVERLAY = chosenOverlay.images[shape];
  if (logFile) env.P8FX_LOG = logFile;

  return { windowed, width, height, drawRect: gameRect(width, height, chosenOverlay?.screens[shape]), env };
}

module.exports = { listEffects, effectOptions, shapeFor, DEFAULTS };
