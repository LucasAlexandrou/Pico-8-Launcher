# Pico 8 Game Launcher

A frontend for [PICO-8](https://www.lexaloffle.com/pico-8.php) on Windows, Linux and the Steam Deck. Your cartridges sit in a row above a console. Pick one, watch it slide into the slot, and play.

**You need your own purchased copy of PICO-8.** The launcher uses it to run every game. PICO-8 is not included here and cannot be downloaded from here.

![Your Games, with Penguin Dodger ready to play and more cartridges beside it](docs/images/themes/midnight.png)

This is an unofficial fan project. It is not made, endorsed or supported by Lexaloffle Games.

## What it does

- **Your Games** shows every `.p8.png` cartridge in your Games folder, with an animation that puts the cartridge in when you launch it.
- **Store** opens SPLORE, PICO-8's own game browser. Games SPLORE has listed gather around it, and one press adds a game to Your Games.
- **Settings** has a live preview of how your games will look.
- **Keyboard, mouse and controller** all work, and a guide at the bottom shows the buttons.

| Store | Settings |
|---|---|
| ![The Store, with SPLORE in the middle and games around it](docs/images/store-splore.png) | ![Settings, with a preview of the shader and overlay](docs/images/settings.png) |

## Themes

Five come with the launcher, and you can [make your own](#make-your-own-theme). Midnight, the default, is in the picture at the top.

| Pocket | Seaside |
|---|---|
| ![The Pocket theme, pale with a green screen](docs/images/themes/pocket.png) | ![The Seaside theme, with blue sky and clouds](docs/images/themes/seaside.png) |
| **Campfire** | **Terminal** |
| ![The Campfire theme, a wooden console under the stars](docs/images/themes/campfire.png) | ![The Terminal theme, all in green](docs/images/themes/terminal.png) |

## Shaders and overlays

A shader changes how the picture looks, and an overlay fills the space around it. Mix any of the 8 shaders with any of the 8 overlays, or turn either one off. These are real games running in PICO-8:

| CRT + Living room TV | Arcade monitor + Arcade cabinet |
|---|---|
| ![Penguin Dodger on a wooden television](docs/images/effects/crt-living-room-tv.jpg) | ![Cattle Crisis in an arcade cabinet](docs/images/effects/arcade-monitor-arcade-cabinet.jpg) |
| **Handheld LCD + Handheld** | **Smooth edges + Night meadow** |
| ![Super Hat Girl on a handheld](docs/images/effects/handheld-lcd-handheld.jpg) | ![Snekburd in front of a night meadow](docs/images/effects/smooth-edges-night-meadow.jpg) |
| **Scanlines + Dark room** | **Worn tape + Deep space** |
| ![Crimson Night in a dark frame](docs/images/effects/scanlines-dark-room.jpg) | ![Cryomancer among stars and planets](docs/images/effects/worn-tape-deep-space.jpg) |
| **Amber monitor + Home computer** | **Pocket green + Night stripes** |
| ![Little Town on an old amber computer](docs/images/effects/amber-monitor-home-computer.jpg) | ![Top Speed in four shades of green](docs/images/effects/pocket-green-night-stripes.jpg) |

Penguin Dodger is the only game that comes with the launcher. The others in these pictures were found in SPLORE and belong to their authors, who are named in the [credits](#credits).

## What is included

- **5 themes:** Midnight, Pocket, Seaside, Campfire and Terminal. You can [add your own](#make-your-own-theme).
- **8 shaders:** CRT, Scanlines, Arcade monitor, Handheld LCD, Pocket green, Amber monitor, Worn tape and Smooth edges.
- **8 overlays:** Arcade cabinet, Home computer, Dark room, Handheld, Night meadow, Deep space, Night stripes and Living room TV. Each comes in 4:3, 16:9 and 16:10.
- **4 music tracks** for the launcher, which you can turn off.
- **1 game:** Penguin Dodger, by LucasAlexandrou (lethaldawg). Dodge the orbs that evil seals shoot at you and beat your high score. If you don't want it, delete `penguin_dodger.p8.png` from the Games folder.

## What you need to add

1. **PICO-8**, bought from [Lexaloffle](https://www.lexaloffle.com/pico-8.php). Use the Windows version on Windows, and the Linux 64-bit version on Linux and the Steam Deck.
2. **More games**, if you like. Find them in SPLORE from the Store, or put `.p8.png` files in the Games folder yourself.

## Set it up on Windows

1. Download the Windows `.zip` from [Releases](https://github.com/LucasAlexandrou/Pico-8-Launcher/releases).
2. Unpack it somewhere you can change files, such as `Documents`. Avoid `Program Files`. You get a `Pico 8 Game Launcher` folder.
3. Copy **all** the files from your own PICO-8 folder into the empty `PICO-8` folder inside it. It needs `pico8.exe`, `pico8.dat` and `SDL2.dll`, not only the program. If you would rather leave PICO-8 where it is, choose it later in the launcher under **Settings > PICO-8 > Choose another PICO-8**.
4. Open `pico8-launcher.exe`. The program is not signed, so Windows may show a warning first. Only continue if you downloaded it from this page.
5. Pick a game and press **Play**. Penguin Dodger is already there. Your own `.p8.png` games go in the `Games` folder.

## Set it up on a Steam Deck

1. Press the Steam button, then **Power > Switch to Desktop**.
2. Download the `.AppImage` from [Releases](https://github.com/LucasAlexandrou/Pico-8-Launcher/releases) and put it in a folder of its own, such as `Pico 8` in Home.
3. Right-click the file, open **Properties > Permissions**, and allow it to run as a program. The exact words depend on your SteamOS version.
4. Open it once. It makes three folders beside itself: `PICO-8`, `Games` and `Themes`. Then close it.
5. Download the **Linux 64-bit** PICO-8 from your Lexaloffle account and unpack it into `PICO-8`. The Windows version does not work here.
6. In Steam, still in Desktop Mode, choose **Games > Add a Non-Steam Game to My Library > Browse** and pick the AppImage. If you can't see it, change the file type to All Files.
7. Return to Gaming Mode and start it from your library, under Non-Steam. Use a Gamepad layout in its Steam controller settings.

## Set it up on other Linux computers

1. Download the `.AppImage` from [Releases](https://github.com/LucasAlexandrou/Pico-8-Launcher/releases) and put it in a folder of its own.
2. Allow it to run, in your file manager or with `chmod +x` and the file's name.
3. Open it once, so it makes the `PICO-8`, `Games` and `Themes` folders beside itself.
4. Unpack your Linux 64-bit PICO-8 into `PICO-8`, then open the launcher again.

If the launcher cannot write to its own folder, it says so and uses `Pico 8 Game Launcher` in your home folder.

## Controls

| | Keyboard | Mouse | Controller |
|---|---|---|---|
| Browse | Left, Right, Page Up/Down, Home, End, or a title's first letter | Wheel, arrows, or click a cartridge | D-pad or left stick |
| Play | Enter or Space | Click the front cartridge, or Play | A (bottom face button) |
| Change screen | Tab to the names at the top | Click the names | Shoulder buttons |
| Go back | Escape | | B (right face button) |
| Fullscreen or window | F11 | | |
| Close the launcher | Tab to Exit | Click Exit | Menu (Start), then A |
| **Leave a game or SPLORE** | Alt + F4 | | Hold LB + RB (L1 + R1) |

## Make your own theme

Every `.css` file in the `Themes` folder is a theme. Copy one, change its name and colours, and pick it in Settings. The launcher updates as soon as you save. `How to make a theme.txt` in that folder explains the rest.

## Updating

- **Windows:** unpack the new version into a new folder, then copy your `PICO-8` and `Games` folders into it, and any themes you made. The new version comes with Penguin Dodger again, so delete it if you don't want it.
- **Steam Deck and Linux:** replace the AppImage with the new one, under the same name. Your folders stay as they are.

## If something goes wrong

- **PICO-8 is not found:** check that all of its files are in the `PICO-8` folder, and that it is the version for your system.
- **A game looks wrong, or does not start:** set Shader and Overlay to None in Settings and try again.
- **On Linux,** `effects-log.txt` and `controller-log.txt` in `~/.config/pico8-launcher` say what happened in the latest game. Look through them before you share them, because they can contain folder names from your computer.

Shaders and overlays are drawn by a small helper inside PICO-8's window while it runs. It does not change any PICO-8 files.

This is an early version, and v0.1 has not been tested on a real Steam Deck yet. If something is broken, please [open an issue](https://github.com/LucasAlexandrou/Pico-8-Launcher/issues).

## Made by AI

Everything in the launcher was created by AI, directed by LucasAlexandrou. That includes all of its code, images, overlays, shaders, themes, music, sounds and text, this page too. The games shown in the pictures are not part of the launcher.

The exceptions are the parts made by other people, listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md), and the game Penguin Dodger, which is LucasAlexandrou's own.

## Credits

- **[Lexaloffle Games](https://www.lexaloffle.com)** makes PICO-8 and SPLORE. Please support them by [buying PICO-8](https://www.lexaloffle.com/pico-8.php). PICO-8 is their trademark.
- **[Slot](https://github.com/slot-cfw/slot)**, started by [Brandon Kowalski](https://github.com/BrandonKowalski), inspired the look of the frontend.
- **The games in the pictures:** Cattle Crisis by Lazy Devs, Crimson Night by Fictionity, Cryomancer by Suezou, Humbox and Little Town by Milena Sorokina, Picatto by Doriencey, Snekburd by Werxzy, and Super Hat Girl and Top Speed by Benvium. The Store picture shows more games from SPLORE. All of them belong to their authors. You can play them through SPLORE.
- **[Departure Mono](https://departuremono.com)** by Helena Zhang is the font.
- **[Electron](https://www.electronjs.org)** and **[stb_image](https://github.com/nothings/stb)** are used to build it.

## Licence

The launcher is under the [MIT Licence](LICENSE): use it, change it and share it however you want, as long as you keep the licence text with it.

The licence does not cover the [parts made by other people](THIRD-PARTY-NOTICES.md), which keep their own licences, or Penguin Dodger, which remains the property of its author. It also gives you no rights to PICO-8.

## Working on it

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) to run the launcher from its source or build it yourself.
