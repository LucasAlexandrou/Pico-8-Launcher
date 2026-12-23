'use strict';
// A named pipe stands in for a controller. The bytes are what Linux really sends.
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');
const { watchPad, hasButtons } = require('../src/main/pad-watch');

const skip = process.platform !== 'linux' && 'reads controllers the Linux way';
const L1 = 0x136;
const R1 = 0x137;
// The key capabilities of an Xbox 360 pad, which is also what Steam's own gamepad looks like.
const XBOX = '7cdb000000000000 0 0 0 0';
const KEYBOARD = '402000000 3803078f800d001 feffffdfffefffff fffffffffffffffe';

function event(type, code, value) {
  const bytes = Buffer.alloc(24);
  bytes.writeUInt16LE(type, 16);
  bytes.writeUInt16LE(code, 18);
  bytes.writeInt32LE(value, 20);
  return bytes;
}

test('tells gamepads from keyboards', () => {
  assert.equal(Boolean(hasButtons(XBOX, [0x130, L1, R1])), true);
  assert.equal(Boolean(hasButtons(KEYBOARD, [0x130, L1, R1])), false);
});

test('reports one hold of L1 + R1, and ignores a short press', { skip }, async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pads-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, keys] of [['event0', KEYBOARD], ['event1', XBOX]]) {
    fs.mkdirSync(path.join(root, name, 'device/capabilities'), { recursive: true });
    fs.writeFileSync(path.join(root, name, 'device/capabilities/key'), keys);
  }
  const devices = path.join(root, 'dev');
  fs.mkdirSync(devices);
  execFileSync('mkfifo', [path.join(devices, 'event0'), path.join(devices, 'event1')]);

  let held = 0;
  const words = [];
  const stop = watchPad(() => { held += 1; }, (word) => words.push(word), { devices, info: root, holdMs: 200 });
  t.after(stop);
  await wait(100);
  assert.deepEqual(words, ['pad event1']);
  const pad = fs.openSync(path.join(devices, 'event1'), 'w');
  const press = (...events) => fs.writeSync(pad, Buffer.concat(events));

  press(event(1, L1, 1), event(0, 0, 0), event(1, R1, 1));
  await wait(80);
  press(event(1, R1, 0));
  await wait(300);
  assert.equal(held, 0);

  press(event(1, R1, 1));
  await wait(600);
  assert.equal(held, 1);

  press(event(1, L1, 0), event(1, L1, 1));
  await wait(100);
  press(event(1, L1, 0));
  await wait(60);
  press(event(1, L1, 1));
  await wait(400);
  assert.equal(held, 2);
  fs.closeSync(pad);
});
