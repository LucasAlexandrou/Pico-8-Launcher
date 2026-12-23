'use strict';
// Store logic: where PICO-8 keeps downloaded carts, and which of them belong in Your Games.
// Plain Node (no Electron) so it can be tested on its own. Nothing here touches the network:
// Lexaloffle's terms ask automated scripts and third party clients to stay off the site.

const fs = require('fs');
const path = require('path');
const os = require('os');
const { readCart, titleFromFilename } = require('./cart');

const MAX_CART_BYTES = 1024 * 1024;

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

/** PICO-8's own data folder, as given in its manual. */
function defaultDataDir({ platform = process.platform, env = process.env, home = os.homedir() } = {}) {
  if (platform === 'win32') {
    return path.join(env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'pico-8');
  }
  return path.join(home, '.lexaloffle', 'pico-8');
}

/**
 * favourites.txt has one cart a line:
 *   |lid |mid |catsub |author |filename |title
 * lid is the BBS id ("molemole-1", or a bare number for old carts). Local favourites have a
 * filename and no lid. Some older versions are reported to put a path where the id goes.
 */
function parseFavourites(text) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('|')) continue;
    const cells = line.split('|').slice(1).map((cell) => cell.trim());
    const lid = cells[0] || '';
    if (!lid) continue;
    out.push({
      id: path.posix.basename(lid.replace(/\\/g, '/')).replace(/\.p8(\.png)?$/i, '').toLowerCase(),
      author: cells[3] || '',
      title: cells[5] || '',
    });
  }
  return out;
}

/** BBS carts named in activity_log.txt, which PICO-8 writes while a cart is open. */
function parsePlayed(text) {
  const ids = new Set();
  const re = /[\\/]bbs[\\/](?:[^\\/\r\n]+[\\/])*([^\\/\r\n]+?)\.p8\.png/gi;
  for (const match of text.matchAll(re)) ids.add(match[1].toLowerCase());
  return ids;
}

/** A .p8.png cart is a 160x205 PNG. This keeps ordinary pictures out. */
function isCart(file) {
  if (!/\.p8(?: ?\(\d+\))?\.png$/i.test(file)) return false;
  let fd;
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > MAX_CART_BYTES) return false;
    fd = fs.openSync(file, 'r');
    const head = Buffer.alloc(24);
    if (fs.readSync(fd, head, 0, 24, 0) !== 24) return false;
    return head.toString('latin1', 0, 8) === '\x89PNG\r\n\x1a\n'
      && head.readUInt32BE(16) === 160 && head.readUInt32BE(20) === 205;
  } catch {
    return false;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

const cartId = (file) => path.basename(file).replace(/\.p8\.png$/i, '').toLowerCase();

/**
 * @param settings  { get(key), set(key, value) }, the launcher's shared settings
 * @param gamesDir  () => the Games folder beside the app, where every new cart is saved
 * @param looseDir  () => a folder whose loose carts also show in Your Games, or null
 * @param dataDir  only for tests, or a player who runs PICO-8 with -home
 */
function createStore({ settings, gamesDir, looseDir = () => null, dataDir = defaultDataDir() }) {
  const bbsDir = path.join(dataDir, 'bbs');

  function idSet(key) {
    const list = settings.get(key);
    return new Set(Array.isArray(list) ? list : []);
  }

  /** Why each SPLORE cart belongs in Your Games. storeAdded holds picks from the first version. */
  function picks() {
    const favourites = new Map();
    for (const fav of parseFavourites(readText(path.join(dataDir, 'favourites.txt')))) {
      favourites.set(fav.id, fav);
    }
    const played = parsePlayed(readText(path.join(dataDir, 'activity_log.txt')));
    const byHand = idSet('storeAdded');
    return {
      ids: [...favourites.keys(), ...played, ...byHand],
      info: (id) => favourites.get(id),
      reason(id) {
        if (favourites.has(id)) return 'favourite';
        if (byHand.has(id)) return 'added';
        return played.has(id) ? 'played' : null;
      },
    };
  }

  /** The .p8.png files SPLORE has saved. */
  function sploreFiles() {
    try {
      return fs.readdirSync(bbsDir, { recursive: true })
        .map((name) => path.join(bbsDir, name))
        .filter(isCart);
    } catch {
      return [];
    }
  }

  /**
   * SPLORE saves every cart it lists into its own folder. This copies the ones the player
   * favourited or played into the Games folder. Each is copied once, so a game the player
   * deletes from Games stays deleted. Games from before the player had this launcher are left
   * where they are. The Store can still add those one at a time.
   */
  function syncSplore() {
    const { reason, ids } = picks();
    const done = idSet('storeCopied');
    const before = done.size;
    if (!settings.get('storeStarted')) {
      for (const id of ids) done.add(id);
      settings.set('storeStarted', true);
    }
    for (const file of sploreFiles()) {
      const id = cartId(file);
      if (!done.has(id) && reason(id) && importCart(file).ok) done.add(id);
    }
    if (done.size !== before) settings.set('storeCopied', [...done]);
  }

  // Reading a title means decoding the picture, so each file is read once.
  const credits = new Map();
  function describe(file, savedAt) {
    const key = `${file}|${savedAt}`;
    if (!credits.has(key)) {
      let found = {};
      try {
        found = readCart(fs.readFileSync(file));
      } catch {
        // Still listed, under its file name.
      }
      credits.set(key, found);
    }
    const { title, author } = credits.get(key);
    return { title: title || titleFromFilename(path.basename(file)), author: author || '' };
  }

  /** The newest carts SPLORE has saved, up to `limit`, and how many there are in all. */
  function sploreCarts(limit = Infinity) {
    const { info, reason } = picks();
    const found = sploreFiles()
      .map((file) => ({ id: cartId(file), path: file, savedAt: fs.statSync(file).mtimeMs }));
    found.sort((a, b) => b.savedAt - a.savedAt);
    const carts = found.slice(0, limit).map((cart) => {
      const own = describe(cart.path, cart.savedAt);
      const fav = info(cart.id);
      // SPLORE uses the id as the title when it favourites a cart while offline.
      const favTitle = fav && fav.title.toLowerCase() !== cart.id ? fav.title : '';
      const copy = findCopy(cart.path);
      return {
        ...cart,
        title: favTitle || own.title,
        author: fav?.author || own.author,
        reason: reason(cart.id),
        inGames: copy !== null,
        gamePath: copy && path.resolve(copy), // its id in Your Games
      };
    });
    return { carts, total: found.length };
  }

  /** Copies one SPLORE cart into Games because the player asked for it. */
  function addFromSplore(id) {
    const file = sploreFiles().find((name) => cartId(name) === id);
    if (!file) return { ok: false, code: 'NOT_LISTED', message: 'SPLORE no longer has that game.' };
    const result = importCart(file);
    if (result.ok) settings.set('storeCopied', [...idSet('storeCopied').add(id)]);
    return result;
  }

  // Browsers save a second download as "name.p8 (1).png", or "name.p8(1).png" in Firefox.
  const stemOf = (file) => path.basename(file).replace(/\.p8(?: ?\(\d+\))?\.png$/i, '');
  const targetFor = (dir, stem, n) => path.join(dir, `${stem}${n === 1 ? '' : `_${n}`}.p8.png`);

  /** Finds this exact cart where Your Games looks, under its own name or a numbered one. */
  function findCopy(file) {
    let bytes;
    try {
      bytes = fs.readFileSync(file);
    } catch {
      return null;
    }
    for (const dir of [gamesDir(), looseDir()].filter(Boolean)) {
      try {
        for (let n = 1; ; n += 1) {
          const target = targetFor(dir, stemOf(file), n);
          if (fs.readFileSync(target).equals(bytes)) return target;
        }
      } catch {
        // The next name is free, so there is no copy in this folder.
      }
    }
    return null;
  }

  /** Copies a cart into Games. The original stays, and nothing is overwritten. */
  function importCart(file) {
    const name = path.basename(file);
    if (!isCart(file)) {
      return { ok: false, code: 'NOT_A_CART', message: `${name} is not a PICO-8 cartridge.` };
    }
    try {
      const bytes = fs.readFileSync(file);
      // Every finished PNG closes with an IEND chunk. PICO-8 may still be writing this one.
      if (!bytes.includes('IEND')) {
        return { ok: false, code: 'INCOMPLETE', message: `${name} has not finished downloading.` };
      }
      const existing = findCopy(file);
      if (existing) return { ok: true, path: existing, already: true };
      fs.mkdirSync(gamesDir(), { recursive: true });
      for (let n = 1; ; n += 1) {
        const target = targetFor(gamesDir(), stemOf(file), n);
        try {
          fs.writeFileSync(target, bytes, { flag: 'wx' });
          return { ok: true, path: target };
        } catch (error) {
          if (error.code !== 'EEXIST') throw error;
        }
      }
    } catch (error) {
      return { ok: false, code: 'COPY_FAILED', message: `Could not save ${name} to your Games folder: ${error.message}` };
    }
  }

  return {
    syncSplore, sploreCarts, addFromSplore, importCart,
  };
}

module.exports = {
  createStore, defaultDataDir, parseFavourites, parsePlayed, isCart,
};
