'use strict';
const { app, BrowserWindow, dialog, ipcMain, screen, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const settings = require('./settings');
const { scanFolders } = require('./library');
const { launchCart, launchSplore, closePico8 } = require('./launcher');
const { choosePico8, currentPico8 } = require('./pico8-setup');
const { createStore } = require('./store');
const storeIpc = require('./store-ipc');
const { appFolders, ensureAppFolders, gamesFolderIsNew } = require('./app-folders');
const { listEffects, effectOptions } = require('./effects');
const { showHint, hideHint } = require('./hint');
const { watchPad } = require('./pad-watch');
const { addStarterGame } = require('./starter');
const { installThemes, listThemes, currentTheme } = require('./themes');

let win = null;
let carts = [];
let watchers = [];
let running = false;
let store = null;
let padConnected = false;

// Games beside an AppImage still show when the launcher cannot save there and uses another folder.
const besideGames = () => (appFolders().beside ? [path.join(appFolders().beside, 'Games')] : []);

// PICO8_LAUNCHER_CARTS swaps the default folders for one test folder.
const folders = () => {
  const base = process.env.PICO8_LAUNCHER_CARTS ? [process.env.PICO8_LAUNCHER_CARTS] : [appFolders().games, ...besideGames()];
  return [...new Set(base)];
};

// Loose cartridges beside an AppImage. Only that folder itself, which could be Downloads.
const looseFolders = () => (appFolders().beside && !process.env.PICO8_LAUNCHER_CARTS ? [appFolders().beside] : []);

const send = (channel, data) => {
  if (win && !win.isDestroyed()) win.webContents.send(channel, data);
};

const libraryForWindow = () => ({
  carts: carts.map(({ id, title, author, path: file }) => ({ id, title, author, image: pathToFileURL(file).href })),
  folders: folders(),
  warning: appFolders().warning ?? null,
});

async function rescan() {
  await store.syncSplore?.();
  carts = await scanFolders(folders(), looseFolders());
  send('library:changed', libraryForWindow());
  return carts;
}

// New downloads show up without a restart.
function watchFolders() {
  watchers.forEach((w) => w.close());
  watchers = [];
  let timer = null;
  const loose = looseFolders();
  for (const folder of [...folders(), ...loose]) {
    try {
      const watcher = fs.watch(folder, { recursive: !loose.includes(folder) }, () => {
        clearTimeout(timer);
        timer = setTimeout(rescan, 500);
      });
      watcher.on('error', () => watcher.close());
      watchers.push(watcher);
    } catch {
      // The folder does not exist yet. The next focus rescan will find it.
    }
  }
}

// PICO-8 opens on the main display. Windows gives it scaled sizes, because pico8.exe
// is not marked as aware of display scaling. Linux gives it real pixels.
const displaySize = () => {
  const { size, scaleFactor: scale } = screen.getPrimaryDisplay();
  const scaleFactor = process.platform === 'win32' ? 1 : scale;
  return { width: Math.round(size.width * scaleFactor), height: Math.round(size.height * scaleFactor) };
};

// Games and SPLORE both start with the look chosen in Settings.
const launchOptions = () => effectOptions({
  shader: settings.get('shader'),
  overlay: settings.get('overlay'),
  windowed: settings.get('windowed'),
  display: displaySize(),
  // The Linux PICO-8 is the least tried, so keep a note of what happened with it.
  logFile: process.platform === 'linux' ? path.join(app.getPath('userData'), 'effects-log.txt') : undefined,
});

// What the controller helper saw during the latest game or SPLORE, for troubleshooting.
function startPadLog() {
  const file = path.join(app.getPath('userData'), 'controller-log.txt');
  const write = (text, flag) => fs.writeFile(file, `${new Date().toISOString()} ${text}\n`, { flag }, () => {});
  write('PICO-8 opened', 'w');
  return (text) => write(text, 'a');
}

// While PICO-8 covers the launcher, something must keep reading the controller to notice
// the buttons that close PICO-8. pad-watch.js does it. The window does too, for
// controllers it cannot read, and Chromium stops hidden pages
// unless told not to.
async function watchPico8(launching) {
  const throttle = (on) => { if (win && !win.isDestroyed()) win.webContents.setBackgroundThrottling(on); };
  throttle(false);
  const result = await launching.catch((error) => ({ ok: false, code: 'SPAWN_FAILED', message: `PICO-8 could not start: ${error.message}` }));
  if (!result.ok) {
    // Another PICO-8 may be the one that is open, and it still needs the controller.
    if (result.code !== 'ALREADY_RUNNING') throttle(true);
    return result;
  }
  if (padConnected) showHint();
  const log = startPadLog();
  const stopWatching = watchPad(() => log(closePico8() ? 'asked PICO-8 to close' : 'nothing to close'), log);
  const done = () => { stopWatching(); hideHint(); throttle(true); };
  result.exited.then(done, done);
  return result;
}

// Theme files are read again while the launcher is open, so an edit shows as soon as it is saved.
function watchThemes() {
  let timer = null;
  try {
    const watcher = fs.watch(appFolders().themes, () => {
      clearTimeout(timer);
      timer = setTimeout(() => send('themes:changed', themesForWindow()), 200);
    });
    watcher.on('error', () => watcher.close());
  } catch {
    // The folder could not be made. The built-in themes still work.
  }
}

const themesForWindow = () => ({
  themes: listThemes(appFolders().themes),
  current: currentTheme(appFolders().themes, settings.get('theme')),
});

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    useContentSize: true,
    minWidth: 880,
    minHeight: 560,
    fullscreen: true, // width and height are for when F11 turns it off
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    show: false,
    webPreferences: { preload: path.join(__dirname, '..', 'preload.js') },
  });
  win.removeMenu();
  win.once('ready-to-show', () => win.show());
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.key !== 'F11' || input.isAutoRepeat) return;
    event.preventDefault();
    win.setFullScreen(!win.isFullScreen());
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('focus', () => {
    if (!running) rescan().then(watchFolders);
  });
  // The theme goes in the address so the first thing drawn already has its colours.
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'), { query: { theme: themesForWindow().current.url } });
}

ipcMain.handle('library:list', async () => {
  await rescan();
  watchFolders();
  return libraryForWindow();
});

// The window names a cartridge from the library, never a path of its own.
ipcMain.handle('game:launch', async (_event, id) => {
  const cart = carts.find((c) => c.id === id);
  if (!cart) return { ok: false, code: 'CART_MISSING', message: 'That cartridge is no longer in your folders.' };
  if (running) return { ok: false, code: 'ALREADY_RUNNING', message: 'A game is already running.' };
  running = true;
  try {
    const result = await watchPico8(launchCart({ cartPath: cart.path, pico8Path: await currentPico8({ settings }), options: launchOptions() }));
    if (!result.ok) {
      running = false;
      return { ok: false, code: result.code, message: result.message };
    }
    Promise.resolve(result.exited).catch(() => ({ code: null })).then((end) => {
      running = false;
      send('game:exited', { code: end?.code ?? null });
      if (win && !win.isDestroyed()) {
        if (win.isMinimized()) win.restore();
        win.show();
        win.focus();
      }
    });
    return { ok: true, effectsOff: Boolean(result.effectsOff) };
  } catch (error) {
    running = false;
    return { ok: false, code: 'SPAWN_FAILED', message: `PICO-8 could not start: ${error.message}` };
  }
});

ipcMain.handle('app:exit', () => app.quit());
ipcMain.handle('pico8:close', () => closePico8());
ipcMain.on('pad:connected', (_event, connected) => { padConnected = Boolean(connected); });

ipcMain.handle('pico8:choose', () => choosePico8({ dialog, window: win, settings }));
ipcMain.handle('pico8:current', () => currentPico8({ settings }));

ipcMain.handle('folders:open', (_event, name) => {
  const folder = { games: appFolders().games, pico8: appFolders().pico8, themes: appFolders().themes }[name];
  return folder ? shell.openPath(folder) : 'Unknown folder';
});

// Everything the Settings preview needs: shader source, and overlay art for this display.
ipcMain.handle('effects:list', () => {
  const { shaders, overlays } = listEffects();
  const { width, height } = displaySize();
  const shapes = { '4x3': 4 / 3, '16x10': 16 / 10, '16x9': 16 / 9 };
  const off = (shape) => Math.abs(shapes[shape] - width / height);
  const shape = Object.keys(shapes).sort((a, b) => off(a) - off(b))[0];
  return {
    aspect: width / height,
    shape: shape.replace('x', ':'),
    shaders: shaders.map(({ id, name, description, file }) => ({ id, name, description, source: fs.readFileSync(file, 'utf8') })),
    overlays: overlays.map(({ id, name, description, images, screens }) => ({
      id, name, description, image: pathToFileURL(images[shape]).href, screen: screens[shape],
    })),
  };
});

ipcMain.handle('themes:list', () => themesForWindow());

const WINDOW_SETTINGS = ['theme', 'sound', 'music', 'lastCart', 'shader', 'overlay', 'windowed'];
ipcMain.handle('settings:get', () => Object.fromEntries(WINDOW_SETTINGS.map((k) => [k, settings.get(k)])));
ipcMain.handle('settings:set', (_event, key, value) => {
  if (WINDOW_SETTINGS.includes(key)) settings.set(key, value);
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(() => {
    settings.load(path.join(app.getPath('userData'), 'settings.json'));
    installThemes(ensureAppFolders().themes);
    addStarterGame({ settings, games: appFolders().games, isNew: gamesFolderIsNew() });
    watchThemes();
    store = createStore({ settings, gamesDir: () => appFolders().games, looseDir: () => appFolders().beside });
    storeIpc.register({
      store,
      getWindow: () => win,
      getPico8Path: () => currentPico8({ settings }),
      launchSplore: (request) => watchPico8(launchSplore({ ...request, options: launchOptions() })),
      choosePico8: () => choosePico8({ dialog, window: win, settings }),
      onLibraryChanged: rescan,
    });
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}
