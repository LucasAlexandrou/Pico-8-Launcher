'use strict';
// Starts games in the player's own copy of PICO-8. Plain Node, no Electron import.
// PICO-8 itself is never shipped with the launcher.

const { execFile, spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { appFolders } = require('./app-folders');

const isWindows = process.platform === 'win32';

// Names PICO-8 uses for its program file, in the order we prefer them.
const PROGRAM_NAMES = isWindows ? ['pico8.exe'] : ['pico8', 'pico8_64', 'pico8_dyn'];

// PICO-8 closing with an error this soon after starting counts as a failed launch.
const EARLY_EXIT_MS = 700;

// How long PICO-8 gets to close by itself on Linux. Steam's Gaming Mode has no window to close it with.
const CLOSE_MS = 4000;

let running = null;
let closing = null;

const fail = (code, message) => ({ ok: false, code, message });

async function stat(file) {
  try {
    return await fs.stat(file);
  } catch {
    return null;
  }
}

/**
 * Checks that a file or folder the player chose is a usable PICO-8.
 * Resolves to { ok: true, path } or { ok: false, code, message }.
 */
async function checkPico8Path(chosen) {
  if (!chosen) {
    return fail('NO_PICO8', `Put your PICO-8 files in ${appFolders().pico8}, or choose where PICO-8 is.`);
  }

  let program = path.resolve(chosen);
  let info = await stat(program);
  if (!info) {
    return fail('NO_PICO8', `PICO-8 is no longer at ${program}. Choose it again.`);
  }

  if (info.isDirectory()) {
    const folder = program;
    info = null;
    for (const name of PROGRAM_NAMES) {
      program = path.join(folder, name);
      info = await stat(program);
      if (info?.isFile()) break;
      info = null;
    }
    if (!info) {
      if (!isWindows && await stat(path.join(folder, 'pico8.exe'))) {
        return fail('NO_PICO8', `The PICO-8 in ${folder} is for Windows. Download the Linux 64-bit version from your Lexaloffle account and put its files there instead.`);
      }
      return fail('NO_PICO8', `There is no ${PROGRAM_NAMES[0]} in ${folder}.`);
    }
  }

  const name = path.basename(program);
  if (!PROGRAM_NAMES.includes(isWindows ? name.toLowerCase() : name)) {
    return fail('NO_PICO8', `${name} is not PICO-8. Choose the file called ${PROGRAM_NAMES[0]}.`);
  }

  // PICO-8 does not open without these files beside it.
  for (const needed of isWindows ? ['pico8.dat', 'SDL2.dll'] : ['pico8.dat']) {
    if (!(await stat(path.join(path.dirname(program), needed)))) {
      return fail('NO_PICO8', `${needed} is missing beside ${name}. Copy all the files from your PICO-8 folder, not only ${name}.`);
    }
  }

  if (!isWindows) {
    if (!(await canRun(program))) {
      return fail('NO_PICO8', `${program} is not allowed to run. Turn on "Allow executing" in its file properties.`);
    }
  }

  return { ok: true, path: program };
}

/** Copying from Windows or a memory card can lose the permission to run, so it is turned back on. */
async function canRun(program) {
  const allowed = () => fs.access(program, fs.constants.X_OK).then(() => true, () => false);
  if (await allowed()) return true;
  await fs.chmod(program, 0o755).catch(() => {});
  return allowed();
}

/** Checks the PICO-8 folder beside the launcher, and one folder down in case a zip was unpacked there. */
async function checkOwnFolder() {
  const own = appFolders().pico8;
  const entries = await fs.readdir(own, { withFileTypes: true }).catch(() => []);
  const inside = entries.filter((entry) => entry.isDirectory()).map((entry) => path.join(own, entry.name));
  let problem = null;
  for (const folder of [own, ...inside]) {
    const result = await checkPico8Path(folder);
    if (result.ok) return result;
    // An incomplete copy deserves its own message. An empty folder does not.
    if (await hasProgram(folder)) problem ??= result;
  }
  return problem;
}

async function hasProgram(folder) {
  for (const name of [...PROGRAM_NAMES, 'pico8.exe']) {
    if (await stat(path.join(folder, name))) return true;
  }
  return false;
}

/**
 * Looks in the PICO-8 folder beside the launcher first, then on the PATH and in
 * the usual folders. Resolves to a path or null.
 */
async function findPico8() {
  const own = await checkOwnFolder();
  if (own?.ok) return own.path;

  const home = os.homedir();
  const env = process.env;
  const folders = (env.PATH || '').split(path.delimiter).filter(Boolean);

  if (isWindows) {
    for (const root of [env['ProgramFiles(x86)'], env.ProgramFiles]) {
      if (root) folders.push(path.join(root, 'PICO-8'));
    }
    if (env.LOCALAPPDATA) folders.push(path.join(env.LOCALAPPDATA, 'Programs', 'PICO-8'));
  } else {
    folders.push('/opt/pico-8', path.join(home, 'Applications', 'pico-8'), path.join(home, 'Games', 'pico-8'));
  }
  for (const root of [home, path.join(home, 'Downloads'), path.join(home, 'Desktop')]) {
    folders.push(path.join(root, 'pico-8'));
  }

  for (const folder of folders) {
    const result = await checkPico8Path(folder);
    if (result.ok) return result.path;
  }
  return null;
}

async function checkCart(cartPath) {
  const info = cartPath ? await stat(cartPath) : null;
  if (!info?.isFile()) {
    return fail('CART_MISSING', 'This cartridge is no longer where the launcher found it.');
  }
  if (!/\.p8(\.png)?$/i.test(cartPath)) {
    return fail('NOT_A_CART', `${path.basename(cartPath)} is not a PICO-8 cartridge.`);
  }
  return { ok: true };
}

/**
 * Turns launcher options into PICO-8 switches. Anything left out keeps the
 * player's own PICO-8 setting.
 *   windowed: true or false    width, height: window size
 *   drawRect: { x, y, w, h } in window pixels, where PICO-8 draws its screen
 *   env: extra environment variables for PICO-8 only (used by shaders and overlays)
 *   extraArgs: more switches, as an array of strings
 */
function optionArgs({ windowed, width, height, drawRect, extraArgs = [] } = {}) {
  const args = [];
  if (windowed !== undefined) args.push('-windowed', windowed ? '1' : '0');
  if (width !== undefined) args.push('-width', String(width));
  if (height !== undefined) args.push('-height', String(height));
  if (drawRect) args.push('-draw_rect', [drawRect.x, drawRect.y, drawRect.w, drawRect.h].join(','));
  return [...args, ...extraArgs];
}

/**
 * The environment without what the AppImage added for its own use. PICO-8 must find the
 * system's libraries, not the launcher's.
 */
function outsideEnv(env = process.env) {
  if (!env.APPDIR) return { ...env };
  const { APPDIR, APPIMAGE, ARGV0, OWD, ...rest } = env;
  for (const key of ['PATH', 'LD_LIBRARY_PATH', 'XDG_DATA_DIRS', 'GSETTINGS_SCHEMA_DIR']) {
    if (rest[key] === undefined) continue;
    const kept = rest[key].split(':').filter((entry) => entry && entry !== APPDIR && !entry.startsWith(`${APPDIR}/`));
    if (kept.length) rest[key] = kept.join(':');
    else delete rest[key];
  }
  return rest;
}

function start(program, args, env) {
  return new Promise((resolve) => {
    const child = spawn(program, args, {
      cwd: path.dirname(program),
      env: { ...outsideEnv(), ...env },
      stdio: 'ignore',
    });
    running = child;

    const exited = new Promise((done) => {
      child.once('exit', (code, signal) => {
        running = null;
        clearTimeout(closing);
        closing = null;
        done({ code, signal });
      });
    });

    child.once('error', (error) => {
      running = null;
      resolve(fail('SPAWN_FAILED', `PICO-8 could not start (${error.code || error.message}).`));
    });

    child.once('spawn', async () => {
      let timer;
      const settled = new Promise((done) => {
        timer = setTimeout(done, EARLY_EXIT_MS);
      });
      const early = await Promise.race([exited, settled]);
      clearTimeout(timer);
      if (early && early.code !== 0) {
        resolve(fail('CLOSED_EARLY', `PICO-8 closed as soon as it started (code ${early.code ?? early.signal}).`));
      } else {
        resolve({ ok: true, pid: child.pid, exited });
      }
    });
  });
}

let starting = false;

// Only one PICO-8 at a time: two would fight over the same settings and saves.
async function launch(pico8Path, options, modeArgs, check) {
  if (starting || running) {
    return fail('ALREADY_RUNNING', 'PICO-8 is already open. Close it before starting something else.');
  }
  starting = true;
  try {
    const pico8 = (!pico8Path && (await checkOwnFolder())) || (await checkPico8Path(pico8Path));
    if (!pico8.ok) return pico8;
    const ready = check ? await check() : { ok: true };
    if (!ready.ok) return ready;
    const result = await start(pico8.path, [...optionArgs(options), ...modeArgs], options?.env);
    if (result.code !== 'CLOSED_EARLY' || !(options?.env || options?.drawRect)) return result;

    // A problem with the shader or overlay must not stop the player, so try once without them.
    const plain = { ...options, env: undefined, drawRect: undefined };
    const retry = await start(pico8.path, [...optionArgs(plain), ...modeArgs]);
    return retry.ok ? { ...retry, effectsOff: true } : retry;
  } finally {
    starting = false;
  }
}

/**
 * Runs a cartridge. Resolves once PICO-8 has started to
 * { ok: true, pid, exited } where exited is a promise of { code, signal },
 * or to { ok: false, code, message } with a message fit to show the player.
 * effectsOff: true means it only started after leaving out env and drawRect.
 */
function launchCart({ cartPath, pico8Path, options } = {}) {
  const cart = cartPath && path.resolve(cartPath);
  return launch(pico8Path, options, ['-run', cart], () => checkCart(cart));
}

/** Opens SPLORE. Same result as launchCart. */
function launchSplore({ pico8Path, options } = {}) {
  return launch(pico8Path, options, ['-splore']);
}

/**
 * Asks the open PICO-8 to close, the same way its window's close button does, so it
 * saves its settings and game data first. Returns false when none is open. The
 * promise from the launch still reports the exit.
 */
function closePico8() {
  if (!running) return false;
  // Without /F, taskkill sends a normal close request. child.kill() on Windows would not.
  if (isWindows) execFile('taskkill', ['/PID', String(running.pid)], { windowsHide: true }, () => {});
  else if (!closing) {
    const child = running;
    child.kill('SIGTERM');
    closing = setTimeout(() => child.kill('SIGKILL'), CLOSE_MS);
  }
  return true;
}

module.exports = { launchCart, launchSplore, closePico8, findPico8, checkPico8Path, outsideEnv };
