'use strict';
// The folders the player fills: PICO-8 (their own copy), Games (their cartridges) and Themes.
// They sit beside the launcher program. Plain Node, no Electron import.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

/** The folder that holds the launcher program, or the project folder under `npm start`. */
function programFolder({ env = process.env, execPath = process.execPath, packaged = __dirname.includes('app.asar') } = {}) {
  if (env.PICO8_LAUNCHER_ROOT) return path.resolve(env.PICO8_LAUNCHER_ROOT);
  // An AppImage runs from a temporary mount, so use the folder of the file itself.
  if (env.APPIMAGE) return path.dirname(env.APPIMAGE);
  return packaged ? path.dirname(execPath) : path.resolve(__dirname, '..', '..');
}

const NAMES = { pico8: 'PICO-8', games: 'Games', themes: 'Themes' };

const foldersIn = (root) => ({
  root, pico8: path.join(root, NAMES.pico8), games: path.join(root, NAMES.games), themes: path.join(root, NAMES.themes),
});

let newGames = false; // whether the launcher made the Games folder since it opened

// Windows only reports a protected folder when something is written to it.
function makeFolders({ pico8, games, themes }) {
  const probe = path.join(games, `.write-test-${process.pid}`);
  try {
    fs.mkdirSync(pico8, { recursive: true });
    const made = fs.mkdirSync(games, { recursive: true }); // undefined when it was there already
    fs.mkdirSync(themes, { recursive: true });
    fs.writeFileSync(probe, '');
    fs.rmSync(probe);
    newGames ||= made !== undefined;
    return true;
  } catch {
    return false;
  }
}

const homeFolder = () => path.join(os.homedir(), 'Pico 8 Game Launcher');

/** Creates the folders, in the player's home folder if the program's own cannot be written to. */
function createFolders(places = [programFolder(), homeFolder()]) {
  return foldersIn(places.find((root) => makeFolders(foldersIn(root))) ?? places[0]);
}

// The rest is for the AppImage. It is one file that players drop anywhere, so PICO-8 and
// cartridges lying loose beside it count too, and folders that are already there are used.

function subfolders(folder) {
  try {
    return fs.readdirSync(folder, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    return [];
  }
}

/** Finds a folder whatever its capitals, because Linux treats games and Games as different. */
function findFolder(root, name) {
  const names = subfolders(root);
  return path.join(root, names.includes(name) ? name : names.find((n) => n.toLowerCase() === name.toLowerCase()) ?? name);
}

const PROGRAM = /^pico8(_64|_dyn)?(\.exe)?$/;

function holdsPico8(folder) {
  try {
    return fs.readdirSync(folder, { withFileTypes: true }).some((e) => !e.isDirectory() && PROGRAM.test(e.name));
  } catch {
    return false;
  }
}

/** Where PICO-8 is in or beside these folders, or null: its own folder, an unpacked zip, or loose files. */
function findPico8Folder(roots) {
  for (const root of roots) {
    const own = findFolder(root, NAMES.pico8);
    const others = subfolders(root).filter((name) => /^pico[-_ ]?8/i.test(name)).map((name) => path.join(root, name));
    for (const folder of [own, ...others]) {
      if ([folder, ...subfolders(folder).map((name) => path.join(folder, name))].some(holdsPico8)) return folder;
    }
    if (holdsPico8(root)) return root;
  }
  return null;
}

function foldersBeside(root, beside) {
  return {
    root,
    // Looked up each time, so a copy added while the launcher is open is found.
    get pico8() { return findPico8Folder([...new Set([beside, root])]) ?? findFolder(root, NAMES.pico8); },
    games: findFolder(root, NAMES.games),
    themes: findFolder(root, NAMES.themes),
    beside,
  };
}

/**
 * The same as createFolders, for an AppImage in the folder `beside`. Adds:
 *   beside: that folder, to look in for loose files
 *   warning: what to tell the player when it cannot be written to
 */
function createFoldersBeside(beside, spare = homeFolder()) {
  const own = foldersBeside(beside, beside);
  if (makeFolders(own)) return own;
  const other = foldersBeside(spare, beside);
  const saved = makeFolders(other);
  return Object.defineProperty(saved ? other : own, 'warning', {
    value: saved
      ? `The launcher cannot save in its own folder, ${beside}. New games and themes go in ${spare} instead. To keep everything together, move the launcher to a folder you can change.`
      : `The launcher cannot save in its own folder, ${beside}, so new games will not be kept. Move the launcher to a folder you can change, then open it again.`,
  });
}

let folders = null;

/** { root, pico8, games, themes } as full paths, plus beside and warning in an AppImage. */
function appFolders() {
  const { APPIMAGE, PICO8_LAUNCHER_ROOT } = process.env;
  folders ??= APPIMAGE && !PICO8_LAUNCHER_ROOT ? createFoldersBeside(programFolder()) : createFolders();
  return folders;
}

/** Creates the folders again if the player deleted them while the launcher was open. */
function ensureAppFolders() {
  makeFolders(appFolders());
  return appFolders();
}

const gamesFolderIsNew = () => newGames;

module.exports = { gamesFolderIsNew, appFolders, ensureAppFolders, programFolder, createFolders, createFoldersBeside };
