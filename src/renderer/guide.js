'use strict';
// The bar at the bottom that says what each button does right now. It shows controller
// buttons or keyboard keys, whichever was used last. A button can carry its own words
// for "press" in data-guide.
const Guide = (() => {
  // How to get out of a game or SPLORE. The work is in pad-watch.js and input.js.
  const LEAVE = { pad: 'Hold LB + RB', keys: 'Alt + F4' };
  const leaveText = 'hold LB + RB, or press Alt + F4';
  const bar = document.getElementById('guide');
  let device = 'keys';
  let shown = '';

  // [controller buttons, keys, what they do, optional]. null means that device has no button for it.
  const accept = (label) => ['A', 'Enter', label];
  const screens = ['LB RB', 'Tab', 'Screens'];
  const menu = ['Start', null, 'Exit menu'];
  const leave = (label) => [LEAVE.pad, LEAVE.keys, label];

  function items() {
    const on = document.activeElement;
    if (on?.id === 'exit') return [accept('Close launcher'), ['B', null, 'Go back']];
    const at = currentView();
    if (at === 'games') {
      if (state !== 'browse') return [leave('Leave game')];
      const notice = !$('notice').hidden;
      const fix = notice && !$('notice-action').hidden && $('notice-action').textContent;
      return [
        accept(fix || (carts.length ? 'Launch game' : 'Open Games folder')),
        ...(notice ? [['B', 'Esc', 'Close message']] : []),
        ...(carts.length > 1 ? [['dpad-lr', '← →', 'Browse'], ['dpad-ud', 'PgUp PgDn', 'Skip 5', true]] : []),
        screens, menu, leave('Leave game'),
      ];
    }
    const inside = on?.tagName === 'BUTTON' && on.getAttribute('aria-disabled') !== 'true' && $(`${at}-view`).contains(on);
    return [
      ...(inside ? [accept(on.dataset.guide || 'Choose')] : []),
      ['dpad', '← ↑ ↓ →', 'Move', at === 'store'],
      ['B', 'Esc', 'Back'],
      screens, menu,
      ...(at === 'store' ? [leave('Leave SPLORE')] : []),
    ];
  }

  function buttons(names) {
    if (names.startsWith('dpad')) return [Object.assign(document.createElement('i'), { className: names.replace('-', ' ') })];
    const words = names.split(' ');
    return words.map((word) => (word === '+' || word === 'Hold'
      ? Object.assign(document.createElement('span'), { textContent: word })
      : Object.assign(document.createElement('kbd'), { textContent: word })));
  }

  function draw() {
    const list = items().filter((item) => item[device === 'pad' ? 0 : 1]);
    const key = JSON.stringify([device, innerWidth, list]);
    if (key === shown) return;
    shown = key;
    const nodes = list.map((item) => {
      const node = document.createElement('li');
      node.append(...buttons(item[device === 'pad' ? 0 : 1]), item[2]);
      return node;
    });
    bar.replaceChildren(...nodes);
    // A narrow window drops the extras first, then whatever is last.
    const spare = [...nodes.filter((_, i) => list[i][3]), ...nodes.filter((_, i) => !list[i][3]).reverse()];
    while (bar.scrollWidth > bar.clientWidth && spare.length > 1) spare.shift().remove();
  }

  // Several things often change at once, so draw after they have all settled.
  let waiting = false;
  function update() {
    if (waiting) return;
    waiting = true;
    queueMicrotask(() => { waiting = false; draw(); });
  }

  function use(next) {
    if (next === device) return;
    device = next;
    document.body.dataset.device = next; // the mouse stays out of the way of a controller
    update();
  }

  addEventListener('keydown', () => use('keys'), true);
  addEventListener('mousedown', () => use('keys'), true);
  addEventListener('mousemove', (e) => { if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) use('keys'); }, true);
  for (const name of ['focusin', 'focusout']) document.addEventListener(name, () => setTimeout(update));
  for (const name of ['viewchange', 'resize']) addEventListener(name, update);
  document.fonts.addEventListener('loadingdone', () => { shown = ''; update(); });

  return { update, use, leaveText, get device() { return device; } };
})();
