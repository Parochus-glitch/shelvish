<!-- Shelvish is a fork of (T)rustyShelf by GGStonks (https://github.com/GGStonks/t-rustyshelf, GPL-3.0),
     which is based on Boxshelf by sassiestrhihno (https://github.com/sassiestrhihno/boxshelf-source, GPL-3.0).
     This README is rewritten for Shelvish; see "Roots and credits" below. -->
<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="renderer/brand/shelvish-logo-dark.svg">
    <img src="renderer/brand/shelvish-logo-light.svg" alt="SHELVISH" width="560">
  </picture>
</h1>

Hi, real human here. This is a slopped together fork of a slopped fork of a slopped launcher that I really enjoyed... until it was seemingly abandoned as so many slopped apps are. This one will be too actually, once I tweak it to my satisfaction. That's all, caveat emptor and all that. Don't expect maintenance or lots of polish... well, hopefully a little polish, that was the point in forking it. Anyway, here's the copy my agent, Splorbt, put together for me: 

A TV-style launcher for your emulators, Steam games and streaming apps: real box art on a 3D shelf,
cases you can open and inspect, disc-loading animations, manuals, RetroAchievements, and one controller
for everything.

Shelvish is a fork of [(T)rustyShelf](https://github.com/GGStonks/t-rustyshelf) by GGStonks, which is
itself based on [Boxshelf](https://github.com/sassiestrhihno/boxshelf-beta) by sassiestrhihno. Most of
what you see here is their work; Shelvish changes a few things to taste (below) and releases its own
builds. Bugs in Shelvish belong in [this repo's issues](https://github.com/Parochus-glitch/shelvish/issues);
bugs that also happen in (T)rustyShelf or Boxshelf are better reported upstream, where the fix helps
everyone.

> **This is Shelvish's source code** (Windows: Electron; Linux: an Electron AppImage; Android: Capacitor,
> in `android-app\`), released under the [GNU GPL v3.0](LICENSE). Ready-made builds are on the
> [releases page](https://github.com/Parochus-glitch/shelvish/releases).

## What's different in Shelvish

Shelvish is a full rebrand of the fork — name, logo, icons, app identity and data folders
(`~/Shelvish`, with older `~/TrustyShelf` / `~/Boxshelf` folders migrated on first run) — plus the
changes below, current as of **v1.14.6.0**.

**Cases and box shapes**

- **Spines only on the left side.** As boxes scroll and turn, the spine appears only when the box
  rotates to reveal its left side, the side the spine is on on a real retail box. The right side is
  solid: the case colour for CD/DVD and plastic cartridge cases, and for printed cardboard boxes
  (N64, SNES, NES, the Game Boy family and the like) the dominant colour of the right edge of the
  front cover — so Super Mario 64's right side is solid red.
- **Fully solid cases.** No transparency in any case style (glare and sheen over the solid case are
  kept), and no disc-case seam or shading line on cartridge/cardboard boxes.
- **Real box shapes per region.** Game Boy, Game Boy Color and Game Boy Advance boxes are square, as
  the real US/EU boxes are. A sole `(Japan)` in the filename gets the Japanese shape: portrait
  Super Famicom and Nintendo 64 boxes, upright Game Boy / Game Boy Color boxes, and square jewel
  cases for Saturn and Sega CD. Multi-region names like `(Japan, USA)` keep the default shape.
  PlayStation and Dreamcast fronts are square jewel-case inserts, so square cover art is no longer
  cropped.

**The shelf**

- **A 3D console beside the games.** Each shelf can start with the console itself as a downloadable
  3D model, grounded on the shelf with a real reflection, larger than the cases. Models are found
  and downloaded in-app through a Sketchfab picker (your own free Sketchfab API token, entered once
  in Settings; models install as `.glb`), or chosen from a file. You can change or remove a model,
  set its shelf facing, rotate it 90°, resize it and reset it — saved per system. The viewer is
  fully gamepad-controlled, prompts follow the input in hand, and its text fades away while you
  look.
- **A shelf that always looks filled.** Every case carries a filled placeholder front until its
  cover lands, and visible covers load first, so scrolling never leaves blank cases waiting on art.
- **Easing that feels like easing.** Moving between cases glides with a balanced, velocity-aware
  ease — perceptible on a single step, keeping up under a held stick, retargeting cleanly in
  reverse — and it works even when Windows animation is turned off. (Shelvish's own Reduce motion
  setting still governs the shelf.)
- **Long sessions stay quick.** Console models and cover caches are bounded and disposed of
  properly instead of accumulating, so the shelf doesn't get more sluggish the longer it runs.

**Library**

- **A Ports shelf for Quiver and RecompLauncher.** Installed Quiver Launcher and RecompLauncher
  games (ports and static recompilations) get their own shelf, wearing the original game's box
  art. Only actually-downloaded installs with a real executable appear; machine-formatted names
  are cleaned up for display and art matching. Portable installs are found too — Settings → Find
  Quiver / RecompLauncher searches your drives (including external ones), and if the drive is
  unplugged the shelf fills in when it returns. Quiver tools, emulators and launchers, and
  hand-added programs, stay on the Custom shelf.
- **A museum of magazines and TV.** The Museum no longer has shelves of games. Entering it gives you
  the magazine and guide racks and the Retro TV, and navigation only ever lands on a rack or the TV.
  The TV is always there.
- **Tidier menus.** The quick menu opens on the game's actions and has a Rescan row; settings are
  grouped and labelled consistently; the Stremio and Nuvio options are removed from Settings.

## Features

- **A 3D shelf of real boxes.** Every system gets its own shelf of cases at their real proportions,
  with fronts, backs, spines and disc/cartridge labels. Flip a box to see its spine or back, or open
  **Inspect** to turn it freely, open the case, take the disc or cartridge out, and read the manual.
- **Lots of systems.** GameCube, Wii, Wii U, Switch, PS2, PS3, PS4, PSP, PS Vita, 3DS, original Xbox,
  Xbox 360, and the retro shelves (NES through Game Boy Advance, Genesis, Neo Geo, Neo Geo Pocket,
  Game.com, arcade, DOS and more) through their emulators — Dolphin, Cemu, Eden, PPSSPP, PCSX2, RPCS3,
  shadPS4, xemu, Xenia, Azahar, Vita3K, RetroArch, MAME and others. The setup wizard finds your
  emulators and games folders for you.
- **PC games too.** Steam games sit on the PC shelf next to everything else, and installed
  Quiver Launcher / RecompLauncher ports sit on the Ports shelf in the original game's box. On
  Linux, Windows games run through Wine or Proton, your Epic Games library comes in through
  legendary, and a PC games folder treats every folder as a game. On Windows, HoYoPlay games are
  found automatically. Each game's size can be shown on the shelf.
- **Art, manuals and game info fetched for you.** Fronts, backs, spines, labels, descriptions,
  release dates, ratings and manuals come from the libretro thumbnail library, the LaunchBox Games
  Database, GameTDB, GamesDatabase.org and the Internet Archive — with a list to tick through before
  anything downloads, and an **Art match** tool for hacks, translations and mods. ScreenScraper and
  SteamGridDB work with your own account/key.
- **Details and trailers.** Cover, year, genre, players, rating, screenshots, description, your own
  play history, and a trailer that plays over the shelf.
- **RetroAchievements.** Your points, per-game progress and the full achievement list in Details, with
  a recap of what you unlocked when you come back from a game.
- **One controller for everything.** Browse, play, pause and quit with the pad; the Guide/Home menu
  pauses the game and offers save states, screenshots and power options through each emulator's own
  hotkeys. Attract mode drifts through the boxes when you leave the shelf alone, and Shuffle lands on
  a random game.
- **Home, favorites, sort and filter.** Recently played and favorites up front; sort by name, year,
  play time, rating or genre; saved **Looks** recall a whole arrangement in one press.
- **The Museum.** Magazine and guide racks to browse and read, movie/show shelves, and the Retro TV
  playing period commercials — tube set, 70s wood console or flat panel, with sound from where it
  stands.
- **Make it yours.** Themes, backgrounds, sounds and your own menu music, a downloadable 3D model
  of each console on its shelf (Sketchfab picker or your own `themes\<system>\console.glb`, with
  per-system facing and size), per-system launch options, and a phone companion that turns your
  phone into a remote, manual reader and keyboard.
- **Private by default.** No accounts, ads or telemetry; everything stays in the app's own folder, and
  it goes online only for the look-ups you ask for (art, manuals, trailers, achievements).

## Installing a ready-made build

Download the newest release from the [releases page](https://github.com/Parochus-glitch/shelvish/releases):

- **Windows:** `Shelvish-<version>-windows-portable.exe`. Put it in a folder of its own (its `data`
  folder goes beside it) and double-click it. Windows may warn that it's from an unknown publisher:
  More info → Run anyway.
- **Linux (any distribution: CachyOS, Arch, Fedora, Ubuntu, SteamOS …):**
  `Shelvish-<version>-linux.AppImage`. Make it runnable once
  (`chmod +x Shelvish-*-linux.AppImage`, or Properties → Allow executing as a program) and start
  it. If nothing happens, your system lacks FUSE 2, which AppImages use: install it (Arch / CachyOS:
  `sudo pacman -S fuse2`; Fedora: `sudo dnf install fuse fuse-libs`; Ubuntu:
  `sudo apt install libfuse2t64`) or start it with
  `./Shelvish-*-linux.AppImage --appimage-extract-and-run`. Its settings go in `~/Shelvish` (a `~/TrustyShelf` or `~/Boxshelf` folder from an earlier version is moved there on first run).
  On a Steam Deck, in Desktop Mode, it offers to add itself to Steam, for Game Mode.
- **Android (AYN Thor and other handhelds):** `Shelvish-<version>-android.apk`. Open it on the
  device and allow installing from this source when Android asks. (Shelvish has its own app identity,
  so it installs beside an older (T)rustyShelf rather than over it: pick your games folders again in
  the new app — art and manuals already in `TrustyShelf Art` / `TrustyShelf Manuals` folders beside
  your games are found and reused — then uninstall the old app.)

## First run (from the source)

1. Install **Node.js LTS** from nodejs.org (one time).
2. Double-click **Start Shelvish.bat**. The first start installs what it needs (about a minute).
3. The setup wizard opens. Click **Find automatically**, check each system, then open the shelf.

Use **Start Shelvish (window).bat** to run it in a window instead of fullscreen. `npm run dist`
builds a portable `Shelvish.exe` in `dist\` if you'd rather not keep Node around; keep the exe in
this folder.

On Linux from the source: install Node.js, npm and `unzip`, then run `./start-shelvish.sh`
(`--windowed` for a window, `--check` to only get everything ready). Or `npm install` and `npm start`
(`npm run windowed` for a window), or `npm run dist:linux` for
`dist/Shelvish-<version>-linux.AppImage`. With no `data` folder beside the AppImage, settings are
kept in `~/Shelvish`.

## Folder layout (portable)

Emulators and games can live beside the app, and are found there automatically:

```
Shelvish\
  Dolphin\       Dolphin.exe             GameCube + Wii
  Cemu\          Cemu.exe                Wii U
  Eden\          eden.exe                Switch
  PPSSPP\        PPSSPPWindows64.exe     PSP
  PCSX2\         pcsx2-qt.exe            PS2
  RPCS3\         rpcs3.exe               PS3
  shadPS4\       shadPS4.exe             PS4
  xemu\          xemu.exe                Xbox
  Xenia\         xenia_canary.exe        Xbox 360
  Azahar\        azahar.exe              3DS
  ROMS\Gamecube  ROMS\Wii  ROMS\Wii U  ROMS\Switch  ROMS\PSP  ROMS\PS2  ROMS\PS3  ROMS\PS4  ROMS\Xbox  ROMS\Xbox 360  ROMS\3DS
  themes\<system>\   logo.png · boot.mp4 · console.png | console.glb (+ console.json) · cart.glb | disc.glb | umd.glb
  data\          config.json, shelvish.log, caches (art database index, icons, achievements)
```

Games in subfolders are found too; `DLC`, `Updates` and `Patches` folders are skipped. Cover art by
hand: images named like the game file (`Pikmin (USA).png`, `-back`, `-spine`, `-disc`,
`-manual-01.jpg …`) in a `covers` folder inside the games folder.

## Controls

| Action | Keyboard | Xbox / PlayStation |
|---|---|---|
| Browse | ← → | D-pad / left stick |
| Change shelf | ↑ ↓ | LT / RT (or D-pad up/down) |
| Jump by letter | Z / C | LB / RB |
| Play / Open | Enter | A / Cross |
| Back | Esc | B / Circle |
| Flip box (the right stick turns it freely and settles on a side: front, spine, back) | F | Y / Triangle |
| Details | I | X / Square |
| Inspect | V | Click the right stick |
| Shuffle (spin to a random game) | R | Click the left stick |
| Settings · Customize | S · T | Start · Back (short press) |
| Museum | M | Guide/Home panel → Museum |
| Quit a game, or Shelvish from the shelf | | hold L3 + R3 (changeable in Settings → Controller) |
| Exit Shelvish: hold 3 s (or hold the lower bar's **Exit** button) | hold X | |

In a game, **Guide** (or holding View/Back) opens the Home menu: Resume, Save state, Load state,
Screenshot, Power and Quit to shelf, through each emulator's own hotkeys.

## Building and tests

`Build Shelvish.exe.bat` (or `npm run dist`) makes a portable `Shelvish.exe` in `dist\`;
`npm run dist:linux` makes the Linux AppImage. The exe isn't code-signed, so Windows may show a
SmartScreen warning the first time; choose **More info → Run anyway**.

Release builds run on GitHub Actions: a push whose commit message says `For version A.B.C` builds
Windows, Linux and Android and publishes them as the latest release `vA.B.C.0`; `For build` builds
without releasing.

`node scripts/test-all.js` runs the test suite (Node tests, the real app on a virtual screen, the
demo page and the device tests); `--changed` runs only what your changes can affect, and `--list`
shows what would run.

## Roots and credits

Shelvish stands on two projects, and most of the credit is theirs:

- **[Boxshelf](https://github.com/sassiestrhihno/boxshelf-beta)** by
  [sassiestrhihno](https://github.com/sassiestrhihno) — the original 3D shelf launcher this all comes
  from. Its [source](https://github.com/sassiestrhihno/boxshelf-source) is a snapshot of each beta.
  The official Boxshelf download and its issues live on the
  [Boxshelf beta page](https://github.com/sassiestrhihno/boxshelf-beta/releases).
- **[(T)rustyShelf](https://github.com/GGStonks/t-rustyshelf)** by GGStonks — the fork Shelvish is made
  from, which follows Boxshelf's betas and adds PC games on Linux (Wine/Proton, Epic through
  legendary, a PC games folder), game sizes, and more.

Contributors whose work came in along the way include
[TrapEmAll](https://github.com/TrapEmAll) (Museum look-around and side displays, Retro TV commercial
search progress), [supalii](https://github.com/supalii) (custom games on any shelf, the Xbox One
shelf, PC posters, hidden tiles, `docs/LOCALIZATION.md`) and
[Thanks2111](https://github.com/Thanks2111) (Português (Brasil)).

Box art and metadata: [libretro thumbnails](https://thumbnails.libretro.com),
[LaunchBox Games Database](https://gamesdb.launchbox-app.com), [GameTDB](https://www.gametdb.com).
Manuals: [Internet Archive](https://archive.org) collections and
[GamesDatabase.org](https://www.gamesdatabase.org). Box art and manuals are © their publishers.
PC games use [legendary](https://github.com/derrod/legendary) and
[umu-launcher](https://github.com/Open-Wine-Components/umu-launcher). Fonts are under the SIL Open
Font License (see `renderer\fonts\LICENSES`); bundled libraries and their licences are in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Licence

Shelvish is free software: you can redistribute it and/or modify it under the terms of the GNU General
Public License as published by the Free Software Foundation, version 3 ([LICENSE](LICENSE)). It comes
with no warranty.

**The name and logo:** Shelvish is a renamed fork, as Boxshelf's author asks of forks: the GPL covers
the code, not the Boxshelf or (T)rustyShelf names or logos, which stay theirs. If you release a fork
or a modified version of Shelvish, please give it a different name and logo too, so people can tell
them apart (saying it's "based on Shelvish" is welcome).

## When something's off

`data\shelvish.log` records launches, downloads, matches that failed and renderer errors.
Settings → Startup & system → *Open app folder* gets you there. Try Settings → Display →
*Visual effects → Smooth* if the shelf stutters on a large or high-refresh screen.
