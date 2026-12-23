'use strict';
// The Settings view. Every change is saved at once and used by the next launch.
(() => {
  const root = document.getElementById('settings-view');
  const save = (key, value) => window.launcher.setSetting(key, value);
  let preview = null;
  let effects = null;
  let saved = null;

  function el(tag, props = {}, ...children) {
    const { data = {}, ...rest } = props;
    const node = Object.assign(document.createElement(tag), rest);
    Object.assign(node.dataset, data);
    node.append(...children);
    return node;
  }

  // A row of choices where exactly one is on.
  function choices(label, name, options, value, onPick) {
    const about = el('p', { className: 'about' });
    const buttons = options.map((o) => el('button', { type: 'button', role: 'radio', className: 'choice' }, ...(o.picture ? [o.picture] : []), o.name));
    const mark = (picked) => {
      buttons.forEach((b, i) => b.setAttribute('aria-checked', String(options[i].id === picked)));
      about.textContent = options.find((o) => o.id === picked)?.description || '';
    };
    buttons.forEach((b, i) => b.addEventListener('click', () => {
      mark(options[i].id);
      Sound.play('browse');
      onPick(options[i].id);
    }));
    mark(value);
    return el('section', {},
      el('h2', { textContent: label }),
      el('div', { className: 'choices', role: 'radiogroup', ariaLabel: label, data: { name } }, ...buttons),
      about);
  }

  // A tiny console in the theme's own colours.
  function swatch(colours) {
    const node = el('i', { className: 'swatch', ariaHidden: 'true' }, el('b'), el('b'));
    for (const [name, value] of Object.entries(colours)) node.style.setProperty(`--${name}`, value);
    return node;
  }

  let themeSection = null;
  function showThemes({ themes, current }) {
    const open = el('button', { type: 'button', className: 'choice', textContent: 'Open Themes folder', data: { guide: 'Open folder' } });
    open.addEventListener('click', () => window.launcher.openFolder('themes'));
    const next = choices('Theme', 'theme', themes.map((t) => ({ ...t, picture: swatch(t.colours) })), current.id, (id) => {
      save('theme', id);
      Theme.apply(themes.find((t) => t.id === id).url);
    });
    next.append(el('div', { className: 'choices' }, open));
    // An edited theme file rebuilds this part, so keep the player's place in it.
    const place = themeSection ? [...themeSection.querySelectorAll('button')].indexOf(document.activeElement) : -1;
    themeSection?.replaceWith(next);
    themeSection = next;
    if (place >= 0) [...next.querySelectorAll('button')].at(Math.min(place, themes.length))?.focus();
  }
  window.launcher.onThemesChanged((list) => { if (themeSection) showThemes(list); });

  function showEffects() {
    preview.setShader(effects.shaders.find((s) => s.id === saved.shader)?.source);
    preview.setOverlay(effects.overlays.find((o) => o.id === saved.overlay));
  }

  // The label on a cartridge is a 128x128 picture taken from its game.
  async function picture() {
    const canvas = el('canvas', { width: 128, height: 128 });
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#1d2b53';
    ctx.fillRect(0, 0, 128, 128);
    if (carts[index]) {
      const img = new Image();
      img.src = carts[index].image;
      try {
        await img.decode();
        ctx.drawImage(img, 16, 24, 128, 128, 0, 0, 128, 128);
      } catch { /* unreadable cartridge: keep the plain colour */ }
    }
    return canvas;
  }

  const pico8Path = el('p', { className: 'about path' });
  async function showPico8() {
    pico8Path.textContent = await window.launcher.currentPico8() || 'Not found yet. Put your PICO-8 files in the PICO-8 folder beside the launcher.';
  }

  async function build() {
    let themes;
    [saved, effects, themes] = await Promise.all([window.launcher.settings(), window.launcher.effects(), window.launcher.themes()]);
    showThemes(themes);
    const none = { id: null, name: 'None', description: 'Off.' };
    const pick = (key) => (value) => { saved[key] = value; save(key, value); showEffects(); };
    const screen = el('div', { className: 'screen' });
    screen.style.aspectRatio = String(effects.aspect);

    const changePico8 = el('button', { type: 'button', className: 'choice', textContent: 'Choose another PICO-8' });
    changePico8.addEventListener('click', async () => {
      const result = await window.launcher.choosePico8();
      if (result.ok) showPico8();
      else if (result.code !== 'CANCELLED') pico8Path.textContent = result.message;
    });
    const open = (name, text) => {
      const button = el('button', { type: 'button', className: 'choice', textContent: text });
      button.addEventListener('click', () => window.launcher.openFolder(name));
      return button;
    };
    root.replaceChildren(
      el('div', { className: 'options' },
        themeSection,
        choices('Shader', 'shader', [none, ...effects.shaders], saved.shader, pick('shader')),
        choices('Overlay', 'overlay', [none, ...effects.overlays], saved.overlay, pick('overlay')),
        choices('Game window', 'windowed', [
          { id: false, name: 'Fullscreen', description: 'Games fill the screen.' },
          { id: true, name: 'Windowed', description: 'Games open in a window.' },
        ], Boolean(saved.windowed), pick('windowed')),
        choices('Launcher sounds', 'sound', [
          { id: true, name: 'On' }, { id: false, name: 'Off' },
        ], saved.sound, (on) => { Sound.enabled = on; save('sound', on); Sound.play('browse'); }),
        choices('Launcher music', 'music', [
          { id: null, name: 'Off', description: 'No music in the launcher.' },
          { id: 'all', name: 'Play all', description: 'Each track in turn.' },
          ...Music.TRACKS,
        ], saved.music, (id) => { save('music', id); Music.choose(id); }),
        el('section', {}, el('h2', { textContent: 'PICO-8' }), pico8Path,
          el('div', { className: 'choices' }, open('pico8', 'Open PICO-8 folder'), changePico8)),
        el('section', {}, el('h2', { textContent: 'Games' }),
          el('p', { className: 'about', textContent: 'Your Games shows the .p8.png files in the Games folder beside the launcher, and no others.' }),
          el('div', { className: 'choices' }, open('games', 'Open Games folder')))),
      el('div', { className: 'preview' }, screen,
        el('p', { className: 'about', textContent: `Preview on your ${effects.shape} display. Used by games and SPLORE.` })));

    preview = new EffectPreview(screen);
    showEffects();
  }

  let building = null;
  addEventListener('viewchange', async (e) => {
    if (e.detail !== 'settings') { preview?.stop(); return; }
    building ||= build();
    await building;
    dispatchEvent(new Event('viewready'));
    showPico8();
    preview.setPicture(await picture());
    preview.layout();
    if (currentView() === 'settings') preview.run();
  });
})();
