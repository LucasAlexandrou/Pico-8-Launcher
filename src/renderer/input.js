'use strict';
// Controllers, on every screen. Your Games has its own actions (gamesPad). Everywhere
// else the stick moves between buttons, like the arrow keys do.
//   A: press    B: back to Your Games    L1/R1: previous or next screen
//   Menu (Start): go to the Exit button, where A closes the launcher and anything else leaves it
//   L1 + R1, held: close PICO-8 and come back (on Windows src/main/pad-watch.js sees it first)
(() => {
  const buttonsIn = (scope) => [...scope.querySelectorAll('button:not(:disabled)')]
    .filter((b) => b.offsetParent !== null);

  // The nearest button in a direction. Sideways only looks along the same row.
  function move(direction) {
    const scope = $(`${currentView()}-view`);
    const all = buttonsIn(scope);
    if (!all.length) return;
    const from = document.activeElement;
    if (!all.includes(from)) { focus(all.find((b) => b.getAttribute('aria-checked') === 'true') || all[0]); return; }
    const a = from.getBoundingClientRect();
    const flat = direction === 'left' || direction === 'right';
    const sign = direction === 'right' || direction === 'down' ? 1 : -1;
    let best = null;
    let score = Infinity;
    for (const b of all) {
      if (b === from) continue;
      const r = b.getBoundingClientRect();
      const along = sign * (flat ? r.left - a.left : r.top + r.height / 2 - a.top - a.height / 2);
      if (along < 4) continue;
      const gap = flat ? Math.max(0, r.top - a.bottom, a.top - r.bottom) : Math.max(0, r.left - a.right, a.left - r.right);
      if (flat && Math.min(r.bottom, a.bottom) - Math.max(r.top, a.top) <= 0) continue;
      const s = along + gap * 3;
      if (s < score) { score = s; best = b; }
    }
    if (best) focus(best);
  }

  function focus(button) {
    button.focus({ focusVisible: true });
    button.scrollIntoView({ block: 'nearest' });
    Sound.play('browse');
  }

  // A controller has no pointer, so a screen opens with something already picked.
  function land() {
    const scope = $(`${currentView()}-view`);
    if (Guide.device !== 'pad' || inGames() || scope.contains(document.activeElement)) return;
    const all = buttonsIn(scope);
    (all.find((b) => b.getAttribute('aria-checked') === 'true') || all[0])?.focus({ focusVisible: true });
  }
  addEventListener('viewready', land);

  function turnTo(name) {
    if (state !== 'browse' || name === currentView()) return;
    document.activeElement?.blur();
    showView(name);
    land();
    Sound.play('browse');
  }
  const turn = (step) => turnTo(VIEWS[(VIEWS.indexOf(currentView()) + step + VIEWS.length) % VIEWS.length]);

  const exit = $('exit');
  exit.addEventListener('click', () => window.launcher.exit());

  let before = null; // what had focus when Menu was pressed

  function act(name) {
    if (document.activeElement === exit) {
      if (name === 'accept') return exit.click();
      exit.blur();
      if (before?.isConnected && !inGames()) before.focus({ focusVisible: true });
      if (name === 'back' || name === 'menu') return;
    } else if (name === 'menu') {
      if (state === 'browse') { before = document.activeElement; focus(exit); }
      return;
    }
    if (name === 'previous') return turn(-1);
    if (name === 'next') return turn(1);
    if (currentView() === 'games') {
      if (name === 'accept' && !$('notice').hidden && !$('notice-action').hidden) return $('notice-action').click();
      if (name === 'accept' && !carts.length) return $('empty-open').click();
      if (name === 'back') return hideNotice();
      return gamesPad[name]?.();
    }
    if (name === 'back') return turnTo('games');
    if (name !== 'accept') return move(name);
    const on = document.activeElement;
    if (on?.tagName === 'BUTTON') on.click();
    else move('down');
  }

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (inGames()) { if (e.key === 'Escape') hideNotice(); return; }
    const arrow = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[e.key];
    if (arrow) move(arrow);
    else if (e.key === 'Escape') turnTo('games');
    else return;
    e.preventDefault();
  });

  // Buttons are numbered as in the standard layout. Anything already held when the launcher comes
  // back to the front (such as the button that quit a game) waits to be let go first.
  const REPEATS = new Set(['left', 'right', 'up', 'down']);
  const held = {};
  let away = true;
  let awayUntil = 0; // the first readings after coming back can be blank
  let hinted = null;

  const CLOSE_HOLD_MS = 1000;
  let closeSince = 0;

  function read(pads) {
    const down = (i) => pads.some((p) => p.buttons[i]?.pressed);
    const axis = (i, sign) => pads.some((p) => (p.axes[i] || 0) * sign > 0.55);
    return {
      left: down(14) || axis(0, -1), right: down(15) || axis(0, 1),
      up: down(12) || axis(1, -1), down: down(13) || axis(1, 1),
      accept: down(0), back: down(1), previous: down(4), next: down(5), menu: down(9),
    };
  }

  // Runs on a timer, and without focus, because PICO-8 is in front when this matters.
  // The launcher ignores the request when no PICO-8 is open.
  function watchClose() {
    const both = navigator.getGamepads().some((p) => p?.connected && p.buttons[4]?.pressed && p.buttons[5]?.pressed);
    if (!both) { closeSince = 0; return; }
    const now = performance.now();
    closeSince ||= now;
    if (now - closeSince < CLOSE_HOLD_MS) return;
    closeSince = Infinity; // once per hold
    window.launcher.closePico8();
  }
  setInterval(watchClose, 50);

  function poll() {
    requestAnimationFrame(poll);
    if (!document.hasFocus()) { away = true; awayUntil = performance.now() + 500; return; }
    const pads = navigator.getGamepads().filter((p) => p?.connected);
    if (hinted !== pads.length > 0) {
      hinted = pads.length > 0;
      if (hinted) Guide.use('pad');
      window.launcher.padConnected(hinted);
    }
    const now = performance.now();
    for (const [name, on] of Object.entries(read(pads))) {
      if (!on) { held[name] = 0; continue; }
      if (away) { held[name] = Infinity; continue; }
      if (!held[name]) { held[name] = now + 380; Guide.use('pad'); act(name); }
      else if (REPEATS.has(name) && now > held[name]) { held[name] = now + 110; act(name); }
    }
    away = now < awayUntil;
  }
  poll();
})();
