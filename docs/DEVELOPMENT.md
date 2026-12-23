# Working on the launcher

The launcher is Electron with plain JavaScript. You need [Node.js](https://nodejs.org).

## Run it

    npm install
    npm start

The launcher starts in fullscreen. F11 switches between fullscreen and a window.

`npm test` runs the tests. `npm run build:win` and `npm run build:linux` make a folder in `dist/` that runs without Node. `npm run build:appimage`, on Linux, makes `dist/Pico8-Launcher.AppImage` for the Steam Deck and other Linux computers. `npm run release`, on Linux with the `zip` program, makes both downloads and their checksums in `dist/release/`.

Many of the tests use a shell script in place of PICO-8, so they only run on Linux.

Set `PICO8_LAUNCHER_CARTS` to a folder to show the cartridges in that folder instead while testing, and `PICO8_LAUNCHER_ROOT` to choose where the PICO-8, Games and Themes folders are.

## Where things are

- `src/main/` runs in Node: `cart.js` reads titles out of cartridges, `library.js` finds them, `launcher.js` starts PICO-8, `store.js` handles downloads.
- `src/starter/` holds the game that a new player starts with. `src/main/starter.js` puts it in a new `Games` folder once.
- `src/renderer/` is the window: `games.js` is this view and its animation, `backdrop.js` the dithered wall, `sound.js` the sounds, `music.js` the background music.
- `src/renderer/settings/` is the Settings screen and its live preview, `input.js` handles controllers.
- `src/effects/` holds the shaders, overlays and the helper that draws them. `src/main/effects.js` lists them.
- `src/renderer/store/` is the Store: SPLORE in the middle, and the games it has listed around it.
- `src/renderer/guide.js` is the button guide at the bottom. Change it when a button's job changes.
- `src/renderer/themes/` holds the built-in themes, one CSS file each. They are copied to `Themes` on start, never over a file that is already there. `src/main/themes.js` lists them, and `src/renderer/theme.js` loads the chosen one.

`native/` holds the source of both helpers in `src/effects/helper`: `p8fx` draws the effects, and `padwatch` (Windows) notices LB + RB while PICO-8 is in front. On Linux `src/main/pad-watch.js` reads the controllers itself.

`build/` holds the AppImage's icon, a script that makes it start with X11, and `compose-music.js`, which holds the notes of the background music and makes the files in `src/renderer/music` (it needs ffmpeg).

On Linux, `effects-log.txt` and `controller-log.txt` in `~/.config/pico8-launcher` say what happened in the latest game.

The interface font is Departure Mono (SIL Open Font License, see `src/renderer/fonts`).
