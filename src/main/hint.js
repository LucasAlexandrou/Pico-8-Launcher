'use strict';
// A short message over PICO-8 that says how to come back. It never takes focus or clicks.
const { BrowserWindow, screen } = require('electron');
const path = require('node:path');

const SHOW_MS = 6000;
const SIZE = { width: 620, height: 52 };

let hint = null;
let timer = null;

function hideHint() {
  clearTimeout(timer);
  if (hint && !hint.isDestroyed()) hint.destroy();
  hint = null;
}

// Steam's Gaming Mode shows one window at a time, so a second one could cover the game.
const oneWindow = process.env.XDG_CURRENT_DESKTOP === 'gamescope' || Boolean(process.env.GAMESCOPE_WAYLAND_DISPLAY);

function showHint() {
  hideHint();
  if (oneWindow) return;
  // PICO-8 opens on the main display.
  const { x, y, width, height } = screen.getPrimaryDisplay().bounds;
  const window = new BrowserWindow({
    ...SIZE,
    x: Math.round(x + (width - SIZE.width) / 2),
    y: Math.round(y + height - SIZE.height - height * 0.04),
    frame: false,
    resizable: false,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    show: false,
    backgroundColor: '#1d2b53',
  });
  hint = window;
  window.setIgnoreMouseEvents(true);
  window.setAlwaysOnTop(true, 'screen-saver');
  window.once('ready-to-show', () => { if (!window.isDestroyed()) window.showInactive(); });
  window.loadFile(path.join(__dirname, '..', 'renderer', 'hint.html'));
  timer = setTimeout(hideHint, SHOW_MS);
}

module.exports = { showHint, hideHint };
