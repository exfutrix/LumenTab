# LumenTab

Minimalist liquid-glass new tab startpage designed for calm focus, instant navigation, and zero visual clutter.

> **LumenTab** is an independent, GPL-3.0-licensed derivative project based on [Bonjourr](https://github.com/victrme/Bonjourr) by Victor Azevedo and Tahoe Beetschen. It is not affiliated with or supported by the Bonjourr team.

## Features

- **Zero-squeeze group switching** — Switch quick-link groups (or click again to collapse) without shifting the clock, weather, or group bar, highlighted by a sliding liquid-glass capsule.
- **Spotlight local command hub** — Press `Alt+K`, `Ctrl+K`, or `/` (works even when the native searchbar is hidden):
  - Fuzzy & Chinese pinyin search across quick links
  - `>` internal commands (switch groups, start Pomodoro, toggle rain window, mute audio, switch wallpaper)
  - `@` targeted search engine badges
  - Zero-`eval` inline arithmetic with one-click copy toast
  - On-demand Chrome tabs & bookmarks teleport (`optional_permissions` only; default permissions remain strictly `["storage"]`)
  - Strict IME (`isComposing`) and layered `Esc` safety
- **OKLCH adaptive contrast & micro-tint** — Offscreen `32×32` wallpaper sampling applies low-chroma OKLCH glass tinting and automatically lifts a localized upper-center radial scrim whenever clock-zone luminance exceeds `0.68`, with synchronous 0ms restore from `localStorage`.
- **7-track field-recording soundscape** — Ambient mixer with 4 liquid-glass one-click presets and an opt-in **Pomodoro auto-audio** toggle (off by default; fades in smoothly on user gesture and suspends `AudioContext` on pause/stop/exit).
- **WebGL2 refraction rain window & weather wallpaper** — Real-time raindrop refraction over your wallpaper (with automatic 2D canvas fallback) and weather-driven wallpaper switching for clear day, clear night, overcast, and rain.
- **Floating frosted-glass notes & fullscreen Pomodoro** — Distraction-free overlays whose controls fade out cleanly when idle.
- **ESM code-splitting & lazy loading** — Heavy addons (`spotlight`, `soundscape`, `oklch-guard`, `raindrop-fx`) load on demand, keeping the entry bundle lightweight (`main.js` ~9.26 KB gz).

## Known Limits

1. While **Follow weather** is on, a manually selected wallpaper is saved and appears after weather-follow is turned off.
2. If the weather widget is hidden, weather-driven wallpaper retains the last fetched weather state.

## Install & Run Locally

Prerequisites: [Deno](https://docs.deno.com/runtime/) runtime.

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
