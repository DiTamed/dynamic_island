# Dynamic Island for Windows

A small "island" floating at the top center of your screen, inspired by the iPhone's Dynamic Island. Most of the time it is just a pill showing battery, CPU and RAM. Hover or click it and it expands into a control panel with media, network, calendar, developer tools, file conversion and more.

Built with **Tauri 2** (Rust) + **React** + **TypeScript** + **Zustand** + **Framer Motion**. Windows 10/11 only.

## Features

**On the pill**
- Battery, CPU, RAM, a Pomodoro countdown, and Windows notification banners.
- Clock and date in the top-right corner; click it to open a calendar with tasks and timed reminders.

**Tabs when expanded**
- **Overview**: CPU, RAM, battery, volume.
- **Network**: download/upload speed, latency, the connected Wi-Fi.
- **Media**: control whatever player is running (title, artist, artwork, play/pause/skip).
- **File shelf**: hold files temporarily by dropping them in; drag them back out into other apps.
- **Pomodoro**, **Clipboard** (history kept in memory only), **Quick tools**, **Calendar**.
- **Convert**: images (PNG/JPG/WebP/BMP), images → PDF, PDF → TXT, Word/Excel → PDF, merge / split / rotate PDF. Supports drag and drop, choosing the output folder, and opening results straight from the island.
- **Dev**: Git status (branch, ahead/behind, changed files, Fetch), Docker containers (start/stop/restart), open localhost ports.
- **Settings**: Windows color sync, button bar position (top/left/right), per-feature toggles, start with Windows, auto-update.

**Side button bar** (appears when you move the mouse near the island): Wi-Fi (scan, connect), Bluetooth, screen projection, light/dark theme, lock, mute, screenshot, Task Manager, Windows Settings.

**Screen projection**: switch projection mode (PC screen only, duplicate, extend, second screen only), open wireless display, and a live screen preview card (up to 120 fps, depending on your display's refresh rate).

**Floating cards**: a notice when a new PDF appears in a watched folder (with quick actions), Zalo notifications (read from Windows notifications), and reminder cards. Can auto-hide when another app goes fullscreen.

**Spotlight** (`Alt+Space`): quickly find apps, folders and files from your Desktop and Start Menu. AI mode is not implemented yet.

## Usage

| Action | Result |
|---|---|
| Hover and hold still ~0.6 s | Expand the island |
| Click the island | Toggle between pill and expanded view |
| Middle click | Play / pause media |
| Scroll or swipe down | Open the file shelf |
| Scroll or swipe up | Back to the Media tab |
| Swipe left / right | Previous / next track |
| `Alt+Space` | Open or close Spotlight |
| ↑ ↓ in Spotlight | Move through results |
| Tab in Spotlight | Switch between Search and AI |
| Enter | Launch the selected item |
| Esc | Close Spotlight |

**Global hotkeys**

| Keys | Action |
|---|---|
| `Alt+Space` | Open / close Spotlight |
| `Ctrl+Alt+Space` | Expand / collapse the island |
| `Ctrl+Alt+Shift+R` | Reset the UI (close cards, collapse the island) |
| `Ctrl+Alt+Shift+Q` | Quit the app immediately |

**Click-through pill**: when collapsed, the pill does not block the mouse, so you can click through to the app underneath (for example browser tabs behind it). Hold the mouse still on the pill for a moment, or hold `Ctrl`, and the pill starts accepting the mouse. It can be turned off in Settings.

## Installation

Download the latest build from [Releases](https://github.com/DiTamed/dynamic_island/releases) and run `dynamic-island_x.y.z_x64-setup.exe` (or the `.msi`). Installing over an older version keeps your settings, calendar and notes. From version 0.3.0 on, the app can check for and install updates itself from Settings.

**Requirements and optional extras**
- Windows 10/11 with WebView2 (built into Windows 11).
- The Dev tab needs **Git** and/or **Docker** installed and on your PATH.
- Word/Excel → PDF needs Microsoft Office or LibreOffice.
- Zalo cards only appear when Zalo sends Windows notifications and you have allowed the app to read notifications.
- Wi-Fi scanning needs Windows Location services turned on.

## Development

You need Node.js, Rust (MSVC toolchain) and the Tauri 2 prerequisites for Windows.

```powershell
npm install
npm run tauri dev      # run in development
npm run tauri build    # build installers into src-tauri\target\release\bundle
```

The main window is transparent, always on top and click-through. The Rust side (`shell.rs`) checks the cursor position every 25 ms to decide which regions accept the mouse; the UI reports those regions through `set_regions`. The PDF/Zalo/reminder cards and the screen preview card are separate windows rendered by the same frontend (`?view=card`, `?view=display`).

### Layout

```
src/                    React frontend
  app/                  main island and floating-card app views
  components/           tabs, cards, Spotlight, side button bar
  hooks/                system polling, gestures, hotkeys, updater
  lib/                  shared frontend helpers and persistence
  store/                Zustand state and settings persistence
  main.tsx              selects the app view for each Tauri window
src-tauri/src/
  lib.rs                core commands: stats, battery, volume, media, clipboard, cards
  shell.rs              click-through, Wi-Fi/Bluetooth, network, displays
  display.rs            screen preview and projection
  convert.rs, pdf_tools.rs   file conversion and PDF tools
  dev.rs                Git, Docker, localhost ports
  spotlight.rs, shelf.rs     Spotlight and the file shelf
  extras.rs             global hotkeys, Windows accent color
```

The frontend is grouped by responsibility: app roots live in `src/app`, reusable views in `src/components`, behavior in `src/hooks`, shared helpers in `src/lib`, and persistent state in `src/store`. Rust command modules stay under `src-tauri/src` and are registered from `lib.rs`.

### Releasing

Each release is signed so the app can update itself. You need a private signing key (kept out of the repo) and the GitHub CLI (`gh`) logged in, then run:

```powershell
.\release.ps1 -Version 0.3.1 -Notes "What changed"
```

The script bumps the version, builds with signing, generates `latest.json`, commits, tags, pushes and creates the GitHub Release.

## Privacy and safety

- No data leaves your machine. The app only uses the network when you check for updates (it downloads `latest.json` from GitHub).
- Wi-Fi passwords are used only to connect and are never stored or logged.
- Clipboard history lives in memory only and disappears when you quit.
- Commands that launch external programs only accept actions from an allow-list; the file shelf will not open executable file types directly.
- App data (settings, calendar, notes, shelf) is stored in `island.json` in your app data folder. The shelf stores file paths only, not copies of the files.

## Known limitations

- The screen preview only updates when the screen content changes; 60 fps and above use more CPU, so choose 30 fps on slower machines.
- Toggling Wi-Fi/Bluetooth depends on Windows letting the app control radios.
- `Alt+Space` takes over the system window-menu shortcut while the app is running.
- AI mode in Spotlight is not implemented yet.

## License

No license has been chosen yet. If you want others to reuse the code, add a `LICENSE` file (for example MIT).
