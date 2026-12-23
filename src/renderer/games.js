'use strict';
// The Your Games view: a row of cartridges above a console with a slot in it.
// States: browse -> inserting -> starting -> playing -> ejecting -> browse
const $ = (id) => document.getElementById(id);
const view = $('games-view');
const cartsBox = $('carts');
const still = matchMedia('(prefers-reduced-motion: reduce)');

const NEIGHBOURS = 4;     // cartridges kept in the page on each side
const HOLE = 8;           // height of the slot opening, in cartridge pixels
const SHOWING = 100;      // how much of the cartridge stays above the slot when seated
const BAR = 48;           // the names at the top, in CSS pixels
const GUIDE = 40;         // the button guide at the bottom

let carts = [];
let folders = [];
let index = 0;
let state = 'browse';
let u = 2;                // one cartridge pixel, in CSS pixels
let cartTop = 0;
let deckHeight = 0;
let loaded = false;
let exited = null;        // resolves when the running game closes
const nodes = new Map();

function setState(next) {
  state = next;
  view.dataset.state = next;
  Music.hold('game', next === 'starting' || next === 'playing');
  showLcd();
}

// The view ends where the button guide starts.
const stageHeight = () => innerHeight - GUIDE;

function layout() {
  const { innerWidth: w, devicePixelRatio: dpr } = window;
  const h = stageHeight();
  const deckFor = (height) => Math.max(150, Math.min(height * 0.26, 400));
  // Whole device pixels per cartridge pixel, so the art never looks uneven.
  const whole = (fit) => Math.max(1, Math.floor(fit * dpr)) / dpr;
  // The size that suits the whole window. The deck gives up some height for the guide first,
  // so the cartridges only get smaller when there is really no room.
  const deck = deckFor(innerHeight);
  const ideal = Math.min((innerHeight - BAR - deck) / (205 + 22), w / 352, deck / 68);
  u = Math.min(whole(ideal), whole((h - BAR) / (205 + 22 + 68)));
  deckHeight = Math.max(68 * u, Math.min(deckFor(h), h - BAR - (205 + 22) * u));
  deckHeight = Math.round(deckHeight / u) * u;
  const room = h - BAR - deckHeight;
  cartTop = Math.round((BAR + (room - 205 * u - HOLE * u) / 2) / u) * u;
  const root = document.documentElement.style;
  root.setProperty('--u', `${u}px`);
  root.setProperty('--deck-h', `${deckHeight}px`);
  root.setProperty('--cart-top', `${cartTop}px`);
  place();
  Backdrop.draw();
}

function place() {
  const dpr = devicePixelRatio;
  const small = Math.max(1 / dpr, u - 1 / dpr) / u;
  const wanted = new Set();
  for (let i = Math.max(0, index - NEIGHBOURS); i <= Math.min(carts.length - 1, index + NEIGHBOURS); i++) {
    const cart = carts[i];
    wanted.add(cart.id);
    const node = nodes.get(cart.id) || makeNode(cart);
    const d = i - index;
    const scale = d ? small : 1;
    const x = d ? Math.sign(d) * (80 * u + 80 * u * small + 18 * u + (Math.abs(d) - 1) * (160 * small + 12) * u) : 0;
    node.style.transform = `translateX(${x}px) scale(${scale})`;
    node.setAttribute('aria-selected', String(d === 0));
  }
  for (const [id, node] of nodes) {
    if (!wanted.has(id)) { node.remove(); nodes.delete(id); }
  }
  const img = nodes.get(carts[index]?.id)?.querySelector('img');
  if (img?.complete && img.naturalWidth) Backdrop.setTint(img);
}

function makeNode(cart) {
  const node = document.createElement('div');
  node.className = 'cart';
  node.setAttribute('role', 'option');
  node.setAttribute('aria-label', cart.author ? `${cart.title} by ${cart.author}` : cart.title);
  const img = new Image();
  img.alt = '';
  img.draggable = false;
  img.onload = () => { if (carts[index]?.id === cart.id) Backdrop.setTint(img); };
  img.src = cart.image;
  node.append(img);
  node.addEventListener('click', () => {
    if (state !== 'browse') return;
    const at = carts.findIndex((c) => c.id === cart.id);
    if (at === index) insert();
    else select(at);
  });
  nodes.set(cart.id, node);
  cartsBox.append(node);
  return node;
}

function showLcd() {
  const cart = carts[index];
  $('lcd-title').textContent = cart ? cart.title : loaded ? 'No cartridge' : 'Looking for cartridges';
  $('lcd-sub').textContent = cart?.author ? `by ${cart.author}` : '';
  $('lcd-count').textContent = cart ? `${index + 1}/${carts.length}` : '';
  $('lcd-state').textContent = { inserting: 'Inserting', starting: 'Starting', playing: 'Playing', ejecting: 'Ejecting' }[state] || (cart ? 'Ready' : '');
  const busy = state !== 'browse' || !cart;
  $('play').disabled = busy;
  $('prev').disabled = busy || index === 0;
  $('next').disabled = busy || index === carts.length - 1;
  Guide.update();
}

function select(next) {
  if (state !== 'browse' || !carts.length) return;
  const to = Math.max(0, Math.min(carts.length - 1, next));
  hideNotice();
  if (to === index) {
    Sound.play('stop');
    return;
  }
  index = to;
  Sound.play('browse');
  place();
  showLcd();
  window.launcher.setSetting('lastCart', carts[index].id);
}

function showNotice(message, action, label) {
  $('notice').querySelector('p').textContent = message;
  const button = $('notice-action');
  button.hidden = !action;
  button.textContent = label || '';
  button.onclick = action || null;
  $('notice').hidden = false;
  Guide.update();
}
const hideNotice = () => { $('notice').hidden = true; Guide.update(); };

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

// How far the selected cartridge travels, in CSS pixels, to rest in the slot.
const seatedAt = () => stageHeight() - deckHeight - cartTop - SHOWING * u;
const slotMouth = () => stageHeight() - deckHeight - (cartTop + 205 * u);

function dust() {
  const canvas = $('dust');
  const ctx = canvas.getContext('2d');
  const w = canvas.width = Math.ceil(innerWidth / u);
  const h = canvas.height = Math.ceil(stageHeight() / u);
  const floor = h - deckHeight / u - 2;
  const colours = ['#fff1e8', '#c2c3c7', '#ffccaa'];
  const bits = Array.from({ length: 26 }, (_, i) => {
    const side = i % 2 ? 1 : -1;
    return {
      x: w / 2 + side * (82 + Math.random() * 4), y: floor,
      vx: side * (20 + Math.random() * 70), vy: -20 - Math.random() * 70,
      size: Math.random() < 0.4 ? 3 : 2, life: 0.35 + Math.random() * 0.3, colour: colours[i % 3],
    };
  });
  let last = performance.now();
  let age = 0;
  const tick = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    age += dt;
    ctx.clearRect(0, 0, w, h);
    let alive = false;
    for (const b of bits) {
      if (age > b.life) continue;
      alive = true;
      b.vy += 190 * dt;
      b.x += b.vx * dt;
      b.y = Math.min(floor, b.y + b.vy * dt);
      ctx.fillStyle = b.colour;
      const size = age > b.life * 0.6 ? 1 : b.size;
      ctx.fillRect(Math.round(b.x), Math.round(b.y), size, size);
    }
    if (alive) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function shakeDeck() {
  const frames = [0, 3, -1, 1, 0].map((n) => ({ transform: `translateY(${n * u}px)`, easing: 'steps(1, end)' }));
  for (const id of ['deck-back', 'deck-front']) $(id).animate(frames, { duration: 170 });
}

async function insert() {
  const cart = carts[index];
  const node = nodes.get(cart?.id);
  if (state !== 'browse' || !node) return;
  hideNotice();
  setState('inserting');
  const img = node.querySelector('img');
  const seat = seatedAt();
  const mouth = slotMouth();

  if (still.matches) {
    await img.animate([{ opacity: 1 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], 300).finished;
    img.style.transform = `translateY(${seat}px)`;
    Sound.play('clunk');
  } else {
    // Pick it up, line it up over the slot, let it slide in until it catches, push it home.
    const catchAt = mouth + (seat - mouth) * 0.8;
    const at = (y, turn = 0) => `translateY(${y}px) rotate(${turn}deg)`;
    setTimeout(() => Sound.play('slide'), 560);
    await img.animate([
      { transform: at(0), easing: 'cubic-bezier(.2,.8,.3,1)' },
      { transform: at(-14 * u, -3), offset: 0.26, easing: 'ease-in-out' },
      { transform: at(-10 * u, 0), offset: 0.46, easing: 'cubic-bezier(.5,0,.9,.6)' },
      { transform: at(mouth + 6 * u), offset: 0.64, easing: 'cubic-bezier(.1,.6,.4,1)' },
      { transform: at(catchAt) },
    ], { duration: 1050, fill: 'forwards' }).finished;
    await wait(130);
    await img.animate([
      { transform: at(catchAt), easing: 'cubic-bezier(.6,0,1,.6)' },
      { transform: at(seat + 3 * u) },
    ], { duration: 90, fill: 'forwards' }).finished;
    Sound.play('clunk');
    shakeDeck();
    dust();
    img.style.transform = at(seat);
    img.animate([{ transform: at(seat + 3 * u) }, { transform: at(seat) }], { duration: 120, easing: 'steps(3, end)' });
    img.getAnimations().slice(0, -1).forEach((a) => a.cancel());
    await wait(260);
  }

  setState('starting');
  Backdrop.floodTo(1);
  Sound.play('power');
  const gameClosed = new Promise((done) => { exited = done; });
  const [result] = await Promise.all([
    window.launcher.launch(cart.id).catch((e) => ({ ok: false, message: e.message })),
    wait(650),
  ]);
  if (result.ok) {
    if (result.effectsOff) showNotice('This game started without its shader and overlay.');
    setState('playing');
    await gameClosed;
  } else {
    if (result.code === 'NO_PICO8') showNotice(result.message, choosePico8, 'Choose PICO-8');
    else showNotice(result.message || 'The game could not start.');
    await wait(900);
  }
  await eject(img);
}

async function eject(img) {
  setState('ejecting');
  Backdrop.floodTo(0);
  Sound.play('eject');
  const seat = seatedAt();
  img.style.transform = '';
  if (!still.matches) {
    await img.animate([
      { transform: `translateY(${seat}px)`, easing: 'steps(2, end)' },
      { transform: `translateY(${seat + 2 * u}px)`, offset: 0.12, easing: 'cubic-bezier(.1,.8,.3,1)' },
      { transform: `translateY(${-6 * u}px)`, offset: 0.75, easing: 'ease-in-out' },
      { transform: 'translateY(0)' },
    ], { duration: 520 }).finished;
  }
  setState('browse');
  if (pendingLibrary) applyLibrary(pendingLibrary);
}

async function choosePico8() {
  const result = await window.launcher.choosePico8();
  if (result.ok) {
    hideNotice();
    insert();
  } else if (result.code !== 'CANCELLED') {
    showNotice(result.message, choosePico8, 'Choose PICO-8');
  }
}

// A rescan must not swap cartridges around while one is in the slot.
let pendingLibrary = null;
function applyLibrary(library) {
  if (state !== 'browse') { pendingLibrary = library; return; }
  pendingLibrary = null;
  const current = carts[index]?.id;
  carts = library.carts;
  folders = library.folders;
  loaded = true;
  const at = carts.findIndex((c) => c.id === current);
  index = at >= 0 ? at : Math.max(0, Math.min(index, carts.length - 1));
  $('empty').hidden = carts.length > 0;
  $('empty-folders').replaceChildren(...folders.slice(0, 1).map((f) => Object.assign(document.createElement('li'), { textContent: f })));
  place();
  showLcd();
}

function jumpToLetter(letter) {
  const starts = (c) => c.title.toLowerCase().startsWith(letter);
  const after = carts.findIndex((c, i) => i > index && starts(c));
  const to = after >= 0 ? after : carts.findIndex(starts);
  if (to >= 0 && to !== index) select(to);
}

function showView(name) {
  $('games-view').hidden = name !== 'games';
  $('store-view').hidden = name !== 'store';
  $('settings-view').hidden = name !== 'settings';
  document.querySelectorAll('.tab').forEach((t) => {
    if (t.dataset.view === name) t.setAttribute('aria-current', 'page');
    else t.removeAttribute('aria-current');
  });
  if (name === 'games') Backdrop.draw();
  dispatchEvent(new CustomEvent('viewchange', { detail: name }));
}
const VIEWS = ['games', 'store', 'settings'];
// Goes to a game from another screen and puts it in the slot. False when it is not in the row.
function playGame(id) {
  const at = carts.findIndex((c) => c.id === id);
  if (at < 0 || state !== 'browse') return false;
  showView('games');
  if (at !== index) {
    index = at;
    place();
    showLcd();
    window.launcher.setSetting('lastCart', id);
  }
  insert();
  return true;
}
const currentView = () => VIEWS.find((v) => !$(`${v}-view`).hidden);
const inGames = () => !$('games-view').hidden;

addEventListener('keydown', (e) => {
  if (!inGames() || e.ctrlKey || e.altKey || e.metaKey) return;
  const onButton = document.activeElement?.tagName === 'BUTTON';
  if (e.key === 'ArrowLeft') select(index - 1);
  else if (e.key === 'ArrowRight') select(index + 1);
  else if (e.key === 'PageUp') select(index - 5);
  else if (e.key === 'PageDown') select(index + 5);
  else if (e.key === 'Home') select(0);
  else if (e.key === 'End') select(carts.length - 1);
  else if ((e.key === 'Enter' || e.key === ' ') && !onButton && !e.repeat) insert();
  else if (/^[a-z0-9]$/i.test(e.key) && !e.repeat) jumpToLetter(e.key.toLowerCase());
  else return;
  e.preventDefault();
});

// A mouse click must not leave focus on a button, or Enter would press it again
// instead of playing the game.
document.addEventListener('mousedown', (e) => { if (e.target.closest('header button, .key')) e.preventDefault(); });

let wheel = 0;
let wheelReset = 0;
view.addEventListener('wheel', (e) => {
  clearTimeout(wheelReset);
  wheelReset = setTimeout(() => { wheel = 0; }, 160);
  wheel += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  if (Math.abs(wheel) < 60) return;
  select(index + Math.sign(wheel));
  wheel = 0;
}, { passive: true });

// What a controller does here. input.js owns the polling and the other screens.
const gamesPad = {
  left: () => select(index - 1),
  right: () => select(index + 1),
  up: () => select(index - 5),
  down: () => select(index + 5),
  accept: insert,
};

async function start() {
  const saved = await window.launcher.settings();
  addEventListener('themechange', () => Backdrop.draw());
  Sound.enabled = saved.sound;
  Music.choose(saved.music);
  setState('browse');
  layout();

  addEventListener('resize', () => {
    layout();
    const img = nodes.get(carts[index]?.id)?.querySelector('img');
    if (img && (state === 'starting' || state === 'playing')) img.style.transform = `translateY(${seatedAt()}px)`;
  });
  $('prev').onclick = () => select(index - 1);
  $('next').onclick = () => select(index + 1);
  $('play').onclick = () => insert();
  $('empty-open').onclick = () => window.launcher.openFolder('games');
  document.querySelectorAll('.tab').forEach((t) => { t.onclick = () => { if (state === 'browse') showView(t.dataset.view); }; });
  window.launcher.onLibraryChanged(applyLibrary);
  window.launcher.onGameExited(() => exited?.());

  const library = await window.launcher.library();
  index = Math.max(0, library.carts.findIndex((c) => c.id === saved.lastCart));
  applyLibrary(library);
  if (library.warning) showNotice(library.warning);
}
start();
