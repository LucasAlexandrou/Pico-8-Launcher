'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const { listEffects, effectOptions, shapeFor, DEFAULTS } = require('../src/main/effects');

const windows = { platform: 'win32', arch: 'x64' };
const { shaders, overlays } = listEffects();

test('every listed file exists, and the defaults are listed', () => {
  for (const { file } of shaders) assert.ok(fs.existsSync(file), file);
  for (const { images } of overlays) for (const file of Object.values(images)) assert.ok(fs.existsSync(file), file);
  assert.ok(shaders.some(({ id }) => id === DEFAULTS.shader));
  assert.ok(overlays.some(({ id }) => id === DEFAULTS.overlay));
});

test('picks the overlay shape nearest the screen', () => {
  assert.equal(shapeFor({ width: 1024, height: 768 }), '4x3');
  assert.equal(shapeFor({ width: 1366, height: 768 }), '16x9');
  assert.equal(shapeFor({ width: 1280, height: 800 }), '16x10');
  assert.equal(shapeFor({ width: 3440, height: 1440 }), '16x9');
});

test('places the game in the opening', () => {
  const options = effectOptions({ shader: 'crt', overlay: 'stripes', display: { width: 1920, height: 1080 }, ...windows });
  assert.deepEqual(options.drawRect, { x: 512, y: 92, w: 896, h: 896 });
  assert.equal(options.windowed, false);
  assert.equal(options.env.P8FX_DESIGN, '1920x1080');
  assert.match(options.env.P8FX_OVERLAY, /stripes.16x9\.png$/);
});

test('a shader alone uses whole-number scaling, centred', () => {
  const options = effectOptions({ shader: 'lcd', display: { width: 1366, height: 768 }, ...windows });
  assert.deepEqual(options.drawRect, { x: 299, y: 0, w: 768, h: 768 });
  assert.equal(options.env.P8FX_OVERLAY, undefined);
});

test('returns nothing when off, unknown or unsupported', () => {
  const display = { width: 1920, height: 1080 };
  assert.deepEqual(effectOptions({ shader: null, overlay: null, display, ...windows }), {});
  assert.deepEqual(effectOptions({ shader: 'nope', overlay: '../..', display, ...windows }), {});
  assert.deepEqual(effectOptions({ shader: 'crt', overlay: 'stripes', display, platform: 'darwin' }), {});
  assert.deepEqual(effectOptions({ shader: 'crt', overlay: 'stripes', ...windows }), {});
});
