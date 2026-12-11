# FVTT Desktop Client

An **unofficial** desktop client for [Foundry Virtual Tabletop](https://foundryvtt.com) on **Linux (Arch, Debian/Ubuntu)** and **Windows**.

Pick a world from your servers and play. The game runs on your computer, with its code, maps, tokens and music installed locally, while the Foundry server is used for world data and real-time sync with the other players.

> Independent project, not affiliated with Foundry Gaming LLC. "Foundry Virtual Tabletop" is a trademark of its owners. You still need a Foundry license (the GM's) and a running Foundry server.

![World chooser](docs/launcher.png)

## Features

### Choose a world, then play
- The start screen lists the **worlds** of every server you add, with cover image, game system and last session.
- The running world has a **Play** button; you are logged in automatically (user and password are encrypted with the system keychain).
- If you run the server, add its **administrator key**: the client reads the full world list from Foundry's setup screen and can **launch any world**. If another world is running, the client asks for confirmation (connected players get disconnected), closes it and launches the one you picked.
- Works with Foundry v11 to v14, including the new join screen of 14.367 (user name as a text field).

### Local installation
- Every static file the game needs (core code, systems, modules, maps, tokens, audio, fonts) is stored on disk the first time and then **loaded locally**.
- As soon as you enter a world, the client downloads in the background the files of every scene, actor, item, journal and playlist you can see, with a progress notification inside Foundry.
- Media files are served from disk immediately and checked against the server at most once a day. Code is checked once per session with a conditional request, so updated systems and modules are never stale. Pages, the API, socket.io and uploads always go to the server.
- The space used is shown for each server, and can be freed from the menu.

### Export and import servers
- **Export** all servers (top bar) or a single one (server menu → *Export this server*) to a `.json` file: address, user name and options.
- Passwords and administrator keys are left out by default. Tick *Include passwords and administrator key* to add them, encrypted with a passphrase (scrypt + AES-256-GCM): the same passphrase is needed to import them.
- **Import** from the top bar, the empty start screen, or by dropping the file on the window. A preview lists each server as *new* or *update* (same address and user name); updating keeps the server's saved passwords, worlds and installed files.

### Automatic updates
- Installed copies update themselves from the GitHub releases: the Windows installer and the AppImage download in the background and install when you close the app; `.deb` and `.pacman` packages download in the background and install from the world chooser (your system asks for the administrator password).
- The MSI package, the portable Windows exe, the `tar.gz` archive and the AUR package can't replace themselves: the client tells you when a new release is out and opens its download page.
- Checks run at startup and every 6 hours; automatic download can be turned off in the settings. Details are logged to `logs/updater.log`.

### Desktop app comforts
- Separate session per server (cookies, cache and data never mix).
- Audio/video chat permissions (microphone, webcam), clipboard, notifications and pointer lock, granted only to the configured server.
- Pop-out sheets and journals (including the PopOut! module) stay in the app; external links open in your browser.
- Graphics settings: hardware acceleration, ignore Chromium's GPU blocklist (helps on Linux), unlocked frame rate, force X11 on Wayland.
- Music and sounds start right away, without the browser's "click to enable audio".
- Optional acceptance of a self-signed certificate, per server and only for that host.
- Interface in English, Italian and Spanish (automatic from the system language, or chosen in the settings).

## Installation

Download the packages from the [Releases](../../releases) page.

| System | File | Command |
|---|---|---|
| Arch / Manjaro / EndeavourOS | `fvtt-desktop-client-<version>-x86_64.pacman` | `sudo pacman -U fvtt-desktop-client-*.pacman` |
| Debian / Ubuntu / Mint / Pop!_OS | `fvtt-desktop-client_<version>_amd64.deb` | `sudo apt install ./fvtt-desktop-client_*_amd64.deb` |
| Any Linux | `fvtt-desktop-client-<version>-x86_64.AppImage` | `chmod +x *.AppImage && ./fvtt-desktop-client-*.AppImage` |
| Windows 10/11 (installer) | `fvtt-desktop-client-<version>-setup-x64.exe` | double-click |
| Windows (no installation) | `fvtt-desktop-client-<version>-portable-x64.exe` | double-click |
| Windows (MSI, all users) | `fvtt-desktop-client-<version>-x64.msi` | double-click, or `msiexec /i fvtt-desktop-client-<version>-x64.msi /qn` |

Notes:

- **Windows SmartScreen**: the executables are not signed, so Windows may show "Windows protected your PC". Click *More info → Run anyway*.
- **MSI**: installs for every user of the PC (needs administrator rights) and suits company deployment with GPO, Intune or SCCM. A newer MSI replaces the installed one. MSI installs don't update themselves: the client tells you when a new release is out. Don't install both the MSI and the `setup.exe` on the same PC.
- **AppImage on Ubuntu 24.04+**: AppArmor blocks Chromium's sandbox for AppImages. Use the `.deb` (it installs an AppArmor profile) or start the AppImage with `--no-sandbox`.
- **Arch, AUR**: `packaging/aur/` contains a `PKGBUILD` (`fvtt-desktop-client-bin`) built from the release tarball: `cd packaging/aur && makepkg -si`. It works once the repository is public.
- On Linux desktops without a keyring (i3, Sway, Hyprland…) passwords are stored with weak protection and the app says so. Install `gnome-keyring` or `kwallet` for real encryption.

## Usage

1. **Add server** and paste the address your GM gave you, e.g. `https://foundry.example.com` or `http://192.168.1.10:30000`. Links ending in `/join` work too.
2. Optional: your user name and password in the world, for automatic login.
3. Optional, GM only: the server's **administrator key**, to list and launch worlds. Then use **Refresh world list**.
4. Click **Play** on the running world, or **Launch** on another one.

In-game shortcuts:

| Key | Action |
|---|---|
| `F1` | Client menu (choose world, install world files, cache, log out, about…) |
| `F5` / `Shift+F5` | Reload / reload ignoring cache |
| `F11` | Fullscreen |
| `Ctrl+Shift+L` | Back to the world chooser |
| `Ctrl +` / `Ctrl -` / `Ctrl 0` | Zoom |
| `F12` | Developer tools |

Open a server straight from the command line, handy for a desktop shortcut:

```bash
fvtt-desktop-client --server "Thursday campaign"
```

Settings and data live in `~/.config/FVTT Desktop Client/` on Linux and `%APPDATA%\FVTT Desktop Client\` on Windows; installed game files are under `game-data/` in the same folder.

### How world management works

Foundry keeps one world running per server. The client uses Foundry's own pages, the way you would in a browser: it logs in to `/auth` with the administrator key, reads `game.worlds` on `/setup`, launches with the world's `launch()` method, and closes a running world with the **Return to Setup** form of the join screen. If Foundry asks for something unexpected (a license, an EULA, a migration confirmation), the automation stops and leaves Foundry's page on screen so you can finish by hand.

The full world list can only be read while no world is running; the client remembers it, and refreshes it every time it passes through the setup screen.

## Building from source

Requires Node.js 22.12 or later.

```bash
npm ci
npm start              # run in development
npm run check          # syntax checks and unit tests of pure helpers
npm run dist:linux     # AppImage, deb, pacman, tar.gz in dist/
npm run dist:win       # NSIS installer and portable exe in dist/
```

- The `pacman` package needs `bsdtar` (`libarchive-tools` on Debian/Ubuntu, already there on Arch).
- Building the Windows packages on Linux needs Wine, including 32-bit Wine for the NSIS installer. Letting GitHub Actions do it is easier.
- Icons are generated from `build/icon.svg` with `npm run icons` (needs `rsvg-convert` and ImageMagick).
- Set `FVTT_DEBUG=1` to log the world launch steps to the terminal.
- If a login or another write request is refused by the server (HTTP 400 and the like), the client prints what it sent and what the server answered in the game window's console (`F12`) and appends it to `logs/network.log` in the settings folder. Passwords and other body values are never written. Turning off *Install code and assets on this PC* removes the request handler altogether, so everything goes to the server exactly as Chromium sends it.

## Automatic releases

`.github/workflows/build.yml` builds Linux and Windows on every push and pull request and attaches the packages to the run's artifacts. To publish a release:

```bash
npm version 1.2.0      # updates package.json and creates the v1.2.0 tag
git push --follow-tags
```

…or create a release with a new `v*` tag from GitHub's Releases page. The workflow attaches every package and a `SHA256SUMS.txt` file; release notes written by hand are kept.

## Project layout

```
src/main/main.js         main process: windows, IPC, in-game integration
src/main/game-cache.js   local installation (request handler, disk store, prefetch)
src/main/world-admin.js  world list, launch and shutdown through Foundry's setup pages
src/main/net-utils.js    sessions, permissions, certificates, /api/status
src/main/store.js        settings, servers and known worlds
src/preload/             safe bridges for the launcher and the game window (auto-login)
src/renderer/launcher/   world chooser UI (plain HTML/CSS/JS)
build/                   icons and packaging resources
packaging/aur/           PKGBUILD for the AUR
scripts/                 checks and icon generation
```

Security: every window uses `contextIsolation` and `sandbox`, without `nodeIntegration`. Credentials only reach the preload's isolated world, and only when the page's origin matches the saved server.

## License

[MIT](LICENSE)
