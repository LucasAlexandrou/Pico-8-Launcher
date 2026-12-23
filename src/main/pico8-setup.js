'use strict';
// Choosing and remembering where the player's PICO-8 is.
// `settings` needs get(key) and set(key, value); `dialog` is Electron's dialog.

const { checkPico8Path, findPico8 } = require('./launcher');

/**
 * The PICO-8 the player chose if it still works, otherwise one found in the PICO-8
 * folder beside the launcher or the usual places, otherwise null. Only a choice is
 * saved, so a copy added to the PICO-8 folder later is picked up.
 */
async function currentPico8({ settings }) {
  const saved = await checkPico8Path(await settings.get('pico8Path'));
  if (saved.ok) return saved.path;
  return findPico8();
}

/** Asks the player for their PICO-8 and saves it if it is usable. */
async function choosePico8({ dialog, window, settings }) {
  const windows = process.platform === 'win32';
  const { canceled, filePaths } = await dialog.showOpenDialog(window, {
    title: `Choose ${windows ? 'pico8.exe' : 'pico8'} in your PICO-8 folder`,
    properties: ['openFile'],
    filters: windows ? [{ name: 'PICO-8', extensions: ['exe'] }] : [],
  });
  if (canceled || !filePaths.length) return { ok: false, code: 'CANCELLED' };

  const result = await checkPico8Path(filePaths[0]);
  if (result.ok) await settings.set('pico8Path', result.path);
  return result;
}

module.exports = { currentPico8, choosePico8 };
