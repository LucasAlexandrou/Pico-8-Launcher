'use strict';
// Puts a small script in front of the launcher program in the AppImage, to start it with X11.
// X11 works in both of the Steam Deck's modes. Left to choose, Electron can pick Wayland where
// there is none and close at once, and it has chosen before any of the launcher's own code runs.
const fs = require('node:fs');
const path = require('node:path');

const SCRIPT = `#!/bin/sh
here="$(dirname "$(readlink -f "$0")")"
if [ -n "$DISPLAY" ]; then set -- --ozone-platform=x11 "$@"; fi
exec "$here/pico8-launcher-app" "$@"
`;

exports.default = async ({ appOutDir, electronPlatformName }) => {
  if (electronPlatformName !== 'linux') return;
  const program = path.join(appOutDir, 'pico8-launcher');
  fs.renameSync(program, `${program}-app`);
  fs.writeFileSync(program, SCRIPT, { mode: 0o755 });
};
