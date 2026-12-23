'use strict';
// Puts one game in a new player's Games folder, so there is something to play. Plain Node, no Electron import.
const fs = require('node:fs');
const path = require('node:path');

const STARTER = path.join(__dirname, '..', 'starter');

/**
 * Only on the very first start, and only when the Games folder was made just now. A player who
 * deletes the game, or the whole folder, does not get it back.
 */
function addStarterGame({ settings, games, isNew }) {
  if (settings.get('starterDone')) return;
  settings.set('starterDone', true);
  if (!isNew) return;
  for (const name of fs.readdirSync(STARTER)) {
    try {
      fs.writeFileSync(path.join(games, name), fs.readFileSync(path.join(STARTER, name)), { flag: 'wx' });
    } catch {
      // Already there, or the folder cannot be written to. The launcher works without it.
    }
  }
}

module.exports = { addStarterGame };
