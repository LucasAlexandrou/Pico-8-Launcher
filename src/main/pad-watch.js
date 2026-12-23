'use strict';
// Notices both shoulder buttons being held while PICO-8 is in front. On Windows a small helper
// program does it. On Linux the launcher reads the controllers itself, straight from the
// system, because its window may not hear them behind PICO-8. Plain Node, no Electron import.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const HOLD_MS = 1000;
const PROGRAM = path.join(__dirname, '..', 'effects', 'helper', 'padwatch.exe').replace(/app\.asar(?=[\\/])/, 'app.asar.unpacked');

/**
 * Calls onHeld when both shoulder buttons are held. log gets each word the helper prints.
 * Returns a function that stops watching.
 */
function watchPad(onHeld, log = () => {}, { program = PROGRAM, args = [String(HOLD_MS)], ...linux } = {}) {
  if (process.platform === 'linux') return watchLinux(onHeld, log, linux);
  if (process.platform !== 'win32') return () => {};
  const child = spawn(program, args, { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  child.on('error', (error) => log(`helper did not start: ${error.message}`)); // Alt + F4 still works
  child.stdin.on('error', () => {});
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (text) => {
    for (const word of text.split(/\s+/).filter(Boolean)) {
      log(word);
      if (word === 'held') onHeld();
    }
  });
  return () => child.stdin.end();
}

// Numbers from Linux's input-event-codes.h.
const EV_SYN = 0;
const SYN_DROPPED = 3;
const EV_KEY = 1;
const BTN_SOUTH = 0x130; // every gamepad has this one
const BTN_TL = 0x136;
const BTN_TR = 0x137;
const EVENT_BYTES = 24; // two 8-byte times, type, code, value

/** Whether a "capabilities/key" file, a row of 64-bit hex words with the highest first, has every button. */
function hasButtons(text, buttons) {
  const words = text.trim().split(/\s+/).reverse().map((word) => BigInt(`0x${word}`));
  return buttons.every((n) => ((words[Math.floor(n / 64)] ?? 0n) >> BigInt(n % 64)) & 1n);
}

/**
 * Reads every gamepad without taking it over, so PICO-8 still gets every button. Under Steam this
 * sees the gamepad Steam makes, so it follows the player's Steam Input layout.
 */
function watchLinux(onHeld, log, { holdMs = HOLD_MS, devices = '/dev/input', info = '/sys/class/input' } = {}) {
  const pads = new Map(); // name -> { fd, down, since }
  const refused = new Set();
  const buffer = Buffer.alloc(EVENT_BYTES * 64);
  let nextSearch = 0;

  function search() {
    let names = [];
    try {
      names = fs.readdirSync(devices).filter((name) => /^event\d+$/.test(name));
    } catch {
      // No input devices here at all.
    }
    for (const name of names) {
      if (pads.has(name)) continue;
      try {
        if (!hasButtons(fs.readFileSync(path.join(info, name, 'device/capabilities/key'), 'utf8'), [BTN_SOUTH, BTN_TL, BTN_TR])) continue;
        const fd = fs.openSync(path.join(devices, name), fs.constants.O_RDONLY | fs.constants.O_NONBLOCK);
        pads.set(name, { fd, down: new Set(), since: 0 });
        log(`pad ${name}`);
      } catch (error) {
        if (!refused.has(name)) log(`cannot read ${name}: ${error.code || error.message}`);
        refused.add(name);
      }
    }
  }

  function drop(name) {
    fs.closeSync(pads.get(name).fd);
    pads.delete(name);
  }

  function read(pad) {
    for (;;) {
      let bytes = 0;
      try {
        bytes = fs.readSync(pad.fd, buffer);
      } catch (error) {
        if (error.code === 'EAGAIN') return; // nothing new
        throw error;
      }
      if (!bytes) return;
      for (let at = 0; at + EVENT_BYTES <= bytes; at += EVENT_BYTES) {
        const type = buffer.readUInt16LE(at + 16);
        const code = buffer.readUInt16LE(at + 18);
        if (type === EV_SYN && code === SYN_DROPPED) pad.down.clear();
        if (type !== EV_KEY || (code !== BTN_TL && code !== BTN_TR)) continue;
        if (buffer.readInt32LE(at + 20)) pad.down.add(code);
        else pad.down.delete(code);
      }
    }
  }

  const timer = setInterval(() => {
    const now = performance.now();
    if (now >= nextSearch) { nextSearch = now + 2000; search(); }
    for (const [name, pad] of pads) {
      try {
        read(pad);
      } catch {
        drop(name); // unplugged
        continue;
      }
      if (pad.down.size < 2) { pad.since = 0; continue; }
      pad.since ||= now;
      if (now - pad.since < holdMs) continue;
      pad.since = Infinity; // once per hold
      log('held');
      onHeld();
    }
  }, 30);

  return () => {
    clearInterval(timer);
    for (const name of [...pads.keys()]) drop(name);
  };
}

module.exports = { watchPad, hasButtons };
