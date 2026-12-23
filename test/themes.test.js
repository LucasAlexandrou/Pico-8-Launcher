'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { installThemes, listThemes, currentTheme } = require('../src/main/themes');

function folder(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'themes-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('built-in themes are copied once, and edits are kept', (t) => {
  const dir = folder(t);
  installThemes(dir);
  assert.ok(fs.existsSync(path.join(dir, 'How to make a theme.txt')));
  fs.writeFileSync(path.join(dir, 'pocket.css'), '/* Name: Mine */ :root { --room: red; }');
  fs.rmSync(path.join(dir, 'terminal.css'));
  installThemes(dir);
  assert.ok(fs.existsSync(path.join(dir, 'terminal.css')));
  const pocket = listThemes(dir).find((theme) => theme.id === 'pocket');
  assert.equal(pocket.name, 'Mine');
  assert.deepEqual(pocket.colours, { room: 'red' });
});

test('every built-in theme has a name, a description and the colours for its picture', () => {
  const themes = listThemes(path.join(os.tmpdir(), 'no-such-folder'));
  assert.deepEqual(themes.map((theme) => theme.name), ['Midnight', 'Pocket', 'Seaside', 'Campfire', 'Terminal']);
  for (const { id, description, colours } of themes) {
    assert.ok(description, id);
    assert.equal(Object.keys(colours).length, 7, id);
  }
});

test('a new file is a theme, whatever its name, and a missing choice falls back', (t) => {
  const dir = folder(t);
  fs.writeFileSync(path.join(dir, 'My #1 Theme.css'), '\r\n/*\r\n * Name: Ocean & sky\r\n */\r\n:root{--play:#fff}');
  fs.writeFileSync(path.join(dir, 'plain.css'), 'body {}');
  const themes = listThemes(dir);
  assert.deepEqual(themes.slice(-2).map((theme) => theme.name), ['Ocean & sky', 'plain']);
  assert.match(themes.at(-2).url, /My%20%231%20Theme\.css\?v=\d+$/);
  assert.equal(currentTheme(dir, 'plain').id, 'plain');
  assert.equal(currentTheme(dir, 'gone').id, 'midnight');
});
