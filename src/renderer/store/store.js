'use strict';
// The Store view. Fills <section id="store-view"> with SPLORE in the middle of a wall of the
// games SPLORE has listed, newest closest to it.
(() => {
  const root = document.getElementById('store-view');
  const GAP = 12;
  const CART = { w: 160, h: 205 };
  let last = { sploreOpen: false, splore: { carts: [], total: 0 } };
  let cells = [];           // places for cartridges, nearest to SPLORE first
  let page = 0;
  let wasOpen = false;
  let message = '';         // what just happened. The next move of the focus clears it.

  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  // Paths can hold # ? and %, so build the file URL piece by piece.
  function fileUrl(file) {
    const parts = file.replace(/\\/g, '/').split('/').map(encodeURIComponent);
    if (/^[A-Za-z]%3A$/.test(parts[0])) parts[0] = parts[0].replace('%3A', ':');
    return `file://${parts[0] === '' ? '' : '/'}${parts.join('/')}`;
  }

  const sky = el('canvas', { id: 'store-sky', ariaHidden: 'true' });
  const sploreState = el('span', { className: 'splore-state' });
  const port = el('canvas', { id: 'store-port', ariaHidden: 'true' });
  const splore = el('button', { type: 'button', className: 'splore' },
    port,
    el('span', { className: 'splore-name', textContent: 'SPLORE' }), sploreState);
  splore.dataset.key = 'splore';
  splore.dataset.guide = 'Open SPLORE';
  const wall = el('div', { className: 'store-wall' }, splore);
  const title = el('strong');
  const detail = el('span');
  const about = el('p', { className: 'store-about', role: 'status' }, title, detail);
  const count = el('span', { className: 'store-count' });
  const newer = el('button', { type: 'button', textContent: 'Newer' });
  const older = el('button', { type: 'button', textContent: 'Older' });
  newer.dataset.guide = 'Newer games';
  older.dataset.guide = 'Older games';
  root.replaceChildren(sky, wall, el('div', { className: 'store-foot' }, about, count, newer, older));

  // How big the cartridges are, and where each one goes: three rows, with SPLORE across the
  // middle three columns, so there are always cartridges all the way round it.
  function plan() {
    const { clientWidth: W, clientHeight: H } = wall;
    if (!W || !H) return false;
    const dpr = devicePixelRatio;
    let s = Math.min((H - GAP * 2) / 3 / CART.h, (W - GAP * 4) / 5 / CART.w);
    // Whole device pixels look best, so give up a little size for them.
    const whole = Math.floor(s * dpr) / dpr;
    if (whole > 0 && whole / s > 0.95) s = whole;
    const w = Math.round(CART.w * s);
    const h = Math.round(CART.h * s);
    const fit = Math.floor((W + GAP) / (w + GAP));
    const columns = Math.max(5, fit % 2 ? fit : fit - 1);
    // Spare room goes between the cartridges, up to a point.
    const gapX = Math.min(40, (W - columns * w) / (columns - 1));
    const gapY = Math.min(40, (H - 3 * h) / 2);
    const left = (W - columns * w - (columns - 1) * gapX) / 2;
    const top = (H - 3 * h - 2 * gapY) / 2;
    const at = (column, row) => ({ x: Math.round(left + column * (w + gapX)), y: Math.round(top + row * (h + gapY)) });

    const first = (columns - 3) / 2;
    const start = at(first, 1);
    const box = { x: start.x, y: start.y, w: at(first + 2, 1).x + w - start.x, h };
    Object.assign(splore.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
    splore.dataset.size = h < 190 ? 'small' : h > 280 ? 'large' : '';

    cells = [];
    for (let row = 0; row < 3; row++) {
      for (let column = 0; column < columns; column++) {
        if (row === 1 && column >= first && column < first + 3) continue;
        const { x, y } = at(column, row);
        const far = Math.hypot(x + w / 2 - box.x - box.w / 2, y - box.y);
        cells.push({ x, y, w, h, far, sharp: Math.max(1, Math.ceil(s * dpr)) });
      }
    }
    cells.sort((a, b) => a.far - b.far);
    Sky.aim(box.x + box.w / 2 + wall.offsetLeft, box.y + box.h / 2 + wall.offsetTop);
    return true;
  }

  // Draws the cartridge at a whole number of pixels, a little too big, and lets the page shrink
  // it. That keeps every pixel crisp and the same size at any window size.
  function picture(cart, { sharp }) {
    const canvas = el('canvas', { width: CART.w * sharp, height: CART.h * sharp });
    const img = new Image();
    img.onload = () => {
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    };
    img.src = fileUrl(cart.path);
    return canvas;
  }

  // Pixels streaming out from behind SPLORE. Only runs while the player is looking at it.
  const Sky = (() => {
    const CELL = 4;
    const ctx = sky.getContext('2d');
    const inner = port.getContext('2d'); // the same stars, seen on SPLORE's own screen
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let stars = [];
    let aim = { x: 0, y: 0 };
    let colours = [];
    let running = false;
    let drawn = 0;

    const fresh = (depth) => ({ angle: Math.random() * Math.PI * 2, depth, speed: 0.05 + Math.random() * 0.12, colour: Math.random() < 0.15 ? 2 : Math.random() < 0.4 ? 1 : 0 });

    function size() {
      sky.width = Math.ceil(sky.clientWidth / CELL);
      sky.height = Math.ceil(sky.clientHeight / CELL);
      const count = Math.round((sky.width * sky.height) / 170);
      stars = Array.from({ length: count }, () => fresh(0.12 + Math.random() * 0.88));
      port.width = Math.ceil(splore.clientWidth / CELL);
      port.height = Math.ceil(splore.clientHeight / CELL);
      const style = getComputedStyle(document.documentElement);
      colours = ['--deck-shade', '--text-dim', '--focus', '--lcd-dim', '--lcd-dim', '--lcd-text'].map((name) => style.getPropertyValue(name).trim());
    }

    function draw(dt) {
      const reach = Math.hypot(sky.width, sky.height);
      ctx.clearRect(0, 0, sky.width, sky.height);
      inner.clearRect(0, 0, port.width, port.height);
      for (const star of stars) {
        star.depth += star.speed * dt * (0.25 + star.depth);
        if (star.depth > 1) Object.assign(star, fresh(0.12));
        const r = star.depth ** 1.6 * reach;
        const px = star.depth > 0.62 ? 2 : 1;
        const x = Math.cos(star.angle) * r;
        const y = Math.sin(star.angle) * r;
        ctx.fillStyle = colours[star.colour];
        ctx.fillRect(Math.round(aim.x / CELL + x), Math.round(aim.y / CELL + y), px, px);
        inner.fillStyle = colours[star.colour + 3];
        inner.fillRect(Math.round(port.width / 2 + x), Math.round(port.height / 2 + y), px, px);
      }
    }

    // Games and SPLORE cover the launcher, and must not share the graphics card with this.
    const wanted = () => !root.hidden && document.hasFocus() && !last.sploreOpen && !still.matches;
    function tick(now) {
      running = wanted();
      if (!running) return;
      requestAnimationFrame(tick);
      if (now - drawn < 30) return;
      draw(Math.min(0.1, (now - drawn) / 1000));
      drawn = now;
    }

    return {
      aim(x, y) { aim = { x, y }; size(); draw(0); },
      run() {
        root.classList.toggle('idle', !wanted());
        if (running || !wanted()) return;
        running = true;
        requestAnimationFrame(tick);
      },
    };
  })();

  function cartButton(cart, cell, i) {
    const button = el('button', { type: 'button', className: 'store-cart', ariaLabel: cart.title },
      el('span', { className: 'float' },
        picture(cart, cell),
        ...(cart.inGames ? [el('i', { className: 'tick' })] : [])));
    Object.assign(button.style, { left: `${cell.x}px`, top: `${cell.y}px`, width: `${cell.w}px`, height: `${cell.h}px` });
    button.style.setProperty('--wait', `${-((i * 7) % 11) * 0.4}s`);
    button.dataset.key = `cart:${cart.id}`;
    button.dataset.guide = cart.inGames ? 'Launch game' : 'Add to Your Games';
    button.cart = cart;
    button.addEventListener('click', () => press(cart));
    return button;
  }

  async function press(cart) {
    if (cart.inGames) {
      if (!playGame(cart.gamePath)) say('That game is not in Your Games yet. Try again in a moment.');
      return;
    }
    const result = await window.store.add(cart.id);
    say(result.ok ? `${cart.title} is in Your Games now.` : result.message);
  }

  // The line under the wall: news first, then whatever is pointed at or picked.
  let hovered = null;
  function describe() {
    const focused = root.contains(document.activeElement) ? document.activeElement : null;
    const cart = (Guide.device === 'keys' && hovered?.isConnected ? hovered : focused)?.cart;
    if (message) {
      title.textContent = message;
      detail.textContent = '';
    } else if (cart) {
      title.textContent = cart.title;
      detail.textContent = `${cart.author ? `by ${cart.author}. ` : ''}${cart.inGames ? 'In Your Games' : 'Not in Your Games yet'}`;
    } else if (last.sploreOpen) {
      title.textContent = 'SPLORE is open';
      detail.textContent = `To come back, ${Guide.leaveText}.`;
    } else {
      title.textContent = last.splore.total ? 'Find new games in SPLORE' : 'Games you see in SPLORE will gather here';
      detail.textContent = `To come back, ${Guide.leaveText}.`;
    }
  }
  function say(text) {
    message = text;
    describe();
  }

  // Cartridges are rebuilt on every update, so keyboard and controller focus is put back: on
  // the same one if it is still there, otherwise on the one that took its place.
  function render(state = last) {
    last = state;
    wasOpen = state.sploreOpen;
    const buttons = () => [...root.querySelectorAll('button:not(:disabled)')].filter((b) => !b.hidden);
    const focused = root.contains(document.activeElement) ? document.activeElement : null;
    const place = buttons().indexOf(focused);
    const key = focused?.dataset.key;

    const { carts, total } = state.splore;
    page = Math.max(0, Math.min(page, Math.ceil(total / (cells.length || 1)) - 1));
    const first = page * cells.length;
    const shown = carts.slice(first, first + cells.length);
    wall.replaceChildren(splore, ...shown.map((cart, i) => cartButton(cart, cells[i], i)));
    splore.setAttribute('aria-disabled', String(state.sploreOpen)); // not `disabled`, which would drop focus
    sploreState.textContent = state.sploreOpen ? 'Open now' : 'Find new games';
    count.textContent = shown.length ? `${first + 1}-${first + shown.length} of ${total}` : '';
    count.hidden = newer.hidden = older.hidden = total <= cells.length;
    newer.disabled = page === 0;
    older.disabled = first + shown.length >= total;

    if (focused && (focused.disabled || document.activeElement !== focused)) {
      const now = buttons();
      const same = key && now.find((b) => b.dataset.key === key);
      const pair = { [older.dataset.guide]: newer, [newer.dataset.guide]: older }[focused.dataset.guide];
      (same || (pair && !pair.disabled && pair) || now[Math.min(place, now.length - 1)])?.focus({ focusVisible: Guide.device === 'pad' });
    }
    describe();
    Guide.update();
    Sky.run();
  }

  // One request at a time is enough, and the last one wins.
  async function refresh() {
    if (!cells.length) return;
    render(await window.store.state((page + 1) * cells.length));
  }
  const relayout = () => { if (!root.hidden && plan()) refresh(); };

  splore.addEventListener('click', async () => {
    if (last.sploreOpen || splore.getAttribute('aria-disabled') === 'true') return;
    splore.setAttribute('aria-disabled', 'true');
    say('Starting SPLORE');
    Music.hold('splore', true);
    const result = await window.store.openSplore();
    if (!result.ok) Music.hold('splore', false);
    say(result.ok ? `SPLORE is open. To come back, ${Guide.leaveText}.` : result.message);
    refresh();
  });
  newer.addEventListener('click', () => { page -= 1; message = ''; refresh(); });
  older.addEventListener('click', () => { page += 1; message = ''; refresh(); });

  root.addEventListener('focusin', (e) => { if (e.target.dataset.key !== root.lastKey) message = ''; root.lastKey = e.target.dataset.key; describe(); });
  root.addEventListener('mousemove', (e) => {
    const over = e.target.closest('.store-cart');
    if (over === hovered) return;
    hovered = over;
    if (over && over.dataset.key !== root.lastKey) message = '';
    describe();
  });
  root.addEventListener('mouseleave', () => { hovered = null; describe(); });

  window.store.onChanged((state) => {
    if (wasOpen && !state.sploreOpen) {
      page = 0;
      say('Welcome back. Your Games is up to date.');
    }
    // This can arrive before the view was ever opened, when there is nowhere to put cartridges.
    if (cells.length) render(state);
  });
  addEventListener('viewchange', (e) => {
    if (e.detail !== 'store') return;
    message = '';
    hovered = null;
    page = 0;
    relayout();
  });
  addEventListener('resize', relayout);
  addEventListener('themechange', relayout);
  addEventListener('focus', () => { Sky.run(); relayout(); });
  addEventListener('blur', () => root.classList.add('idle'));
})();
