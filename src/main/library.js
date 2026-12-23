'use strict';
// Finds cartridges on disk. Plain Node, no Electron.
const fs = require('node:fs/promises');
const path = require('node:path');
const { readCart, titleFromFilename } = require('./cart');

async function findCartFiles(folder, inside = true) {
  let entries;
  try {
    entries = await fs.readdir(folder, { withFileTypes: true });
  } catch {
    return []; // A missing or unreadable folder is simply empty.
  }
  const nested = await Promise.all(entries.map((e) => {
    const full = path.join(folder, e.name);
    if (e.isDirectory()) return inside ? findCartFiles(full) : [];
    return e.isFile() && /\.p8\.png$/i.test(e.name) ? [full] : [];
  }));
  return nested.flat();
}

async function describe(file) {
  let info = { title: null, author: null };
  try {
    info = readCart(await fs.readFile(file));
  } catch {
    // Still listed under its file name: PICO-8 has the final say on what runs.
  }
  return { id: file, path: file, title: info.title || titleFromFilename(path.basename(file)), author: info.author };
}

/** `shallow` folders are searched without the folders inside them. */
async function scanFolders(folders, shallow = []) {
  const found = (await Promise.all([...folders.map((f) => findCartFiles(f)), ...shallow.map((f) => findCartFiles(f, false))])).flat();
  const files = [...new Set(found.map((f) => path.resolve(f)))];
  const carts = [];
  for (let i = 0; i < files.length; i += 16) {
    carts.push(...await Promise.all(files.slice(i, i + 16).map(describe)));
  }
  return carts.sort((a, b) =>
    a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true }) || a.path.localeCompare(b.path));
}

module.exports = { scanFolders };
