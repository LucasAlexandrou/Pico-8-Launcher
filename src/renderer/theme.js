'use strict';
// Loads the chosen theme's CSS file. It goes last in the page, so a theme can change
// anything, and Midnight stays underneath for whatever it leaves out.
const Theme = (() => {
  let link = null;
  let current = null;

  function apply(url) {
    if (!url || url === current) return;
    current = url;
    const next = document.createElement('link');
    next.rel = 'stylesheet';
    if (!link) next.setAttribute('blocking', 'render');
    next.href = url;
    // The old theme stays until the new one has arrived, so there is no flash between them.
    next.addEventListener('load', () => {
      if (current !== url) { next.remove(); return; }
      link?.remove();
      link = next;
      dispatchEvent(new Event('themechange'));
    });
    next.addEventListener('error', () => next.remove());
    document.head.append(next);
  }

  apply(new URLSearchParams(location.search).get('theme'));
  window.launcher.onThemesChanged(({ current: theme }) => apply(theme.url));
  return { apply };
})();
