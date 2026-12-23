'use strict';
// Connects the store view to the main process.

const { ipcMain } = require('electron');

/**
 * @param store            from createStore()
 * @param getWindow        () => BrowserWindow
 * @param getPico8Path     async () => string | null
 * @param choosePico8     async () => { ok }, asks the player where PICO-8 is
 * @param launchSplore     async ({ pico8Path }) => { ok, pid, exited } | { ok: false, code, message }
 * @param onLibraryChanged async () => void, runs store.syncSplore() and re-reads Your Games
 */
function register({ store, getWindow, getPico8Path, choosePico8, launchSplore, onLibraryChanged }) {
  let sploreOpen = false;
  let limit = 24;

  const state = () => ({
    sploreOpen,
    splore: store.sploreCarts(limit),
  });

  const changed = async () => {
    await onLibraryChanged();
    const win = getWindow();
    if (win && !win.isDestroyed()) win.webContents.send('store:changed', state());
  };

  // The view asks for more SPLORE carts as the player pages through them.
  ipcMain.handle('store:state', async (_event, count) => {
    if (Number.isInteger(count) && count > 0) limit = count;
    return state();
  });

  ipcMain.handle('store:open-splore', async () => {
    let result = await launchSplore({ pico8Path: await getPico8Path() });
    if (!result.ok && result.code === 'NO_PICO8' && (await choosePico8()).ok) {
      result = await launchSplore({ pico8Path: await getPico8Path() });
    }
    if (!result.ok) return { ok: false, code: result.code, message: result.message };
    sploreOpen = true;
    const closed = () => {
      sploreOpen = false;
      changed();
      const win = getWindow();
      if (win && !win.isDestroyed()) {
        win.show();
        win.focus();
      }
    };
    result.exited.then(closed, closed);
    return { ok: true };
  });

  ipcMain.handle('store:add', async (_event, id) => {
    const result = store.addFromSplore(String(id));
    if (result.ok) await changed();
    return result;
  });
}

module.exports = { register };
