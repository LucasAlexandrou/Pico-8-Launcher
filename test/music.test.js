'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { SONGS } = require('../build/compose-music');

const renderer = path.join(__dirname, '..', 'src', 'renderer');

test('every track has a file, and its loop is as long as music.js says', () => {
  const code = fs.readFileSync(path.join(renderer, 'music.js'), 'utf8');
  const listed = [...code.matchAll(/id: '([^']+)'.*samples: (\d+)/g)].map(([, id, samples]) => ({ id, samples: Number(samples) }));
  assert.deepEqual(listed.map((t) => t.id), SONGS.map((s) => s.id));
  for (const { id, samples } of listed) {
    const song = SONGS.find((s) => s.id === id);
    assert.equal(samples, song.step * song.barSteps * song.bars, id);
    const file = fs.readFileSync(path.join(renderer, 'music', `${id}.ogg`));
    // The last page of an Ogg file says how many samples came before its end.
    const page = file.lastIndexOf('OggS');
    assert.equal(Number(file.readBigInt64LE(page + 6)), samples + 2 * 4410, id);
  }
});
