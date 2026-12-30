# LumenTab

Minimalist liquid-glass new tab startpage designed for calm focus, instant navigation, and zero visual clutter.

> **LumenTab** is an independent, GPL-3.0-licensed derivative project based on [Bonjourr](https://github.com/victrme/Bonjourr) by Victor Azevedo and Tahoe Beetschen. It is not affiliated with or supported by the Bonjourr team.

## Features

- **Keyboard-first blind-typing launcher** — Start typing directly on a clean wallpaper tab (or press `Tab`, `/`, or `Ctrl+K`) to open Spotlight with zero lost leading characters. Press `Alt+Q` (`commands.open-spotlight-tab`) anywhere in Chrome/Edge/Firefox to open a focused clean LumenTab page without blocking the wallpaper.
- **Spotlight command hub**:
  - Chinese pinyin + fuzzy search with local Frecency ranking across quick links & bookmarks
  - Direct site search via link aliases (e.g. `bz keyword`, `gh repo`, `mdn topic`, `zh query`) with configurable fallback search engine
  - Built-in commands (`focus`, `mute`, `rain`, `preset`, `sound`, `notes`, `nextbg`, `settings`, `add`)
  - `> add` bulk link modal supporting multi-line URLs, Markdown links, deduplication, group selection, and on-demand browser bookmark import
  - Zero-`eval` inline arithmetic with copy toast
  - On-demand Chrome tabs & bookmarks teleport (`optional_permissions` only; default permissions remain strictly `["storage"]`)
  - Strict CJK IME (`isComposing` / `keyCode === 229`) and layered `Esc` safety
- **Zero-squeeze group switching** — Switch quick-link groups (or click again to collapse) without shifting the clock, weather, or group bar; mouse wheel/trackpad switching includes displacement threshold (`48px`) and cooldown (`260ms`) protection.
- **OKLCH adaptive contrast & micro-tint** — True sRGB → OKLab → OKLCH wallpaper sampling applies low-chroma glass tinting and automatically lifts an upper-center radial scrim whenever clock-zone luminance exceeds `0.68`. Brightness slider changes recompute contrast without resampling, and custom URL wallpapers use a CORS-safe off-DOM probe without breaking non-CORS images.
- **7-track field-recording soundscape** — Ambient mixer with 4 one-click presets, smooth mute/restore fade, 1%–100% fine volume control, and an opt-in **Pomodoro auto-audio** toggle (off by default).
- **WebGL2 refraction rain window** — Real-time raindrop refraction over your wallpaper (`off` / `window`, `light` / `heavy`) with 50fps active / 15fps overlay-throttled caps, sustained frame-drop downscaling, automatic 2D fine-rain fallback, and `prefers-reduced-motion` support.
- **Floating frosted-glass notes & fullscreen Pomodoro** — Distraction-free overlays whose controls (plus the dock, settings button, and popups) fade out cleanly when idle and wake on pointer or keyboard input.
- **Unified addon config & export/import** — Addon preferences and Frecency history are stored under `lumentab-addons-v1` (with automatic one-time migration from legacy keys) and included in Settings JSON exports (`lumentab-*.json`). `chrome.storage.sync` strips `lumentabAddons` automatically to protect sync quota and privacy.
- **ESM code-splitting & lazy loading** — Heavy addons (`spotlight`, `soundscape`, `oklch-guard`, `raindrop-fx`) load on demand, keeping the entry bundle lightweight.

## Install & Run Locally

Prerequisites: [Deno](https://docs.deno.com/runtime/) 2.x (Deno **2.9+** recommended for `deno.lock` v5).

```bash
# Install dependencies
deno install

# Watch mode per platform
deno task chrome
deno task edge
deno task firefox
deno task online

# Production builds for all 4 platforms
deno task build

# Type check & unit tests
deno task types
deno task test
```

### Chrome / Edge

1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. Click **Load unpacked** and select `release/chrome` (or `release/edge`).

### Firefox

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on**.
3. Select `release/firefox/manifest.json`.

### Web (Online)

Run `deno task online` and visit `http://0.0.0.0:8000/`.

## Attribution & License

LumenTab is licensed under the **[GNU General Public License v3.0](LICENSE.md)** (GPL-3.0).

- **Upstream Base**: Based on [Bonjourr](https://github.com/victrme/Bonjourr) (GPL-3.0) by Victor Azevedo and Tahoe Beetschen.
- **Rain Refraction Engine**: [raindrop-fx](https://github.com/SardineFish/raindrop-fx) (MIT, [license](src/scripts/addons/vendor/raindrop-fx/LICENSE)).
- **Ambient Audio**: Field recordings from [moodist](https://github.com/remvze/moodist) ([notice](src/assets/sounds/NOTICE.txt)).
