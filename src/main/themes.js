'use strict';
// Themes for the launcher window. Each is one .css file in the Themes folder beside the
// launcher, so players can add their own. Plain Node, no Electron import.

const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

// The themes that come with the launcher. Midnight is the default, and also sits under every
// other theme, so a theme only has to name what it changes.
const BUILT_IN = path.join(__dirname, '..', 'renderer', 'themes');
const FIRST = ['midnight', 'pocket', 'seaside', 'campfire', 'terminal'];
const SWATCH = ['room', 'room-mid', 'deck', 'deck-shade', 'lcd', 'lcd-text', 'play'];

function filesIn(folder) {
  try {
    return fs.readdirSync(folder).filter((name) => !name.startsWith('.'));
  } catch {
    return [];
  }
}

/** Puts the built-in themes and the guide in the player's folder. Never overwrites a file. */
function installThemes(folder) {
  for (const name of filesIn(BUILT_IN)) {
    try {
      fs.writeFileSync(path.join(folder, name), fs.readFileSync(path.join(BUILT_IN, name)), { flag: 'wx' });
    } catch {
      // Already there, or the folder is read-only. The built-in copy still works.
    }
  }
}

/** Reads the name, description and a few colours for the picker out of a theme's text. */
function readTheme(css, id) {
  const comment = /\/\*([\s\S]*?)\*\//.exec(css)?.[1] ?? '';
  const line = (key) => new RegExp(`^[\\s*]*${key}:[ \\t]*(\\S.*?)[\\s*]*$`, 'im').exec(comment)?.[1];
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const colours = {};
  for (const key of SWATCH) {
    const value = new RegExp(`--${key}\\s*:\\s*([^;}]+)`).exec(rules)?.[1].trim();
    if (value) colours[key] = value;
  }
  return { id, name: line('Name') || id, description: line('About') || '', colours };
}

/** Every theme, built-in ones first. A file in the player's folder wins over a built-in one. */
function listThemes(folder) {
  const found = new Map();
  for (const place of [BUILT_IN, folder]) {
    for (const file of filesIn(place).filter((name) => /\.css$/i.test(name))) {
      try {
        const full = path.join(place, file);
        const id = file.slice(0, -4).toLowerCase();
        // The version makes the window load the file again after it is edited.
        const url = `${pathToFileURL(full).href}?v=${Math.round(fs.statSync(full).mtimeMs)}`;
        found.set(id, { ...readTheme(fs.readFileSync(full, 'utf8'), id), url });
      } catch {
        // Being saved right now, or unreadable. The next change lists it again.
      }
    }
  }
  const rank = ({ id }) => (FIRST.indexOf(id) + 1) || FIRST.length + 1;
  return [...found.values()].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/** The chosen theme, or the default when its file is gone. */
const currentTheme = (folder, id) => {
  const themes = listThemes(folder);
  return themes.find((theme) => theme.id === id) || themes[0];
};

module.exports = { installThemes, listThemes, currentTheme, readTheme };
