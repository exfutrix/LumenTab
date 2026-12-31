import { type OklchPaletteMeta, readAddonConfig, setOklchSnapshot } from './addon-store.ts'

let lastBrightness = readInlineBrightness()
let persistTimer: ReturnType<typeof setTimeout> | undefined

function clamp(v: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, v))
}

function round3(v: number): number {
    return Math.round(v * 1000) / 1000
}

function readInlineBrightness(): number {
    const raw = document.documentElement.style.getPropertyValue('--brightness').trim()
    const value = Number.parseFloat(raw)
    return Number.isFinite(value) ? clamp(value, 0, 2) : 1
}

function applySnapshotForBrightness(meta: OklchPaletteMeta, brightness: number): OklchPaletteMeta {
    const rawAvg = round3(clamp(meta.rawAvgLuma ?? meta.avgLuma, 0, 1))
    const rawClock = round3(clamp(meta.rawClockZoneLuma ?? meta.clockZoneLuma, 0, 1))
    const avgLuma = round3(clamp(rawAvg * brightness, 0, 1))
    const clockZoneLuma = round3(clamp(rawClock * brightness, 0, 1))
    const chroma = round3(clamp(meta.chroma, 0.04, 0.11))
    const hue = Math.round((((meta.hue % 360) + 360) % 360) * 10) / 10
    const scrimAlpha = clockZoneLuma > 0.68 ? round3(0.18 + Math.min(1, (clockZoneLuma - 0.68) / 0.32) * 0.08) : 0
    const polarity: 'light' | 'dark' = avgLuma >= 0.58 ? 'light' : 'dark'
    const accentColor = `oklch(0.740 ${chroma.toFixed(3)} ${hue.toFixed(1)})`

    const useDarkInk = avgLuma >= 0.76 && clockZoneLuma >= 0.76
    const root = document.documentElement
    root.style.setProperty('--addon-wp-hue', hue.toFixed(1))
    root.style.setProperty('--addon-wp-chroma', chroma.toFixed(3))
    root.style.setProperty('--addon-scrim-alpha', !useDarkInk && scrimAlpha > 0 ? scrimAlpha.toFixed(3) : '0')
    root.style.setProperty('--addon-accent-adaptive', accentColor)
    root.dataset.wallpaperTone = polarity

    if (useDarkInk) {
        root.dataset.wallpaperInk = 'dark'
        delete root.dataset.wallpaperGuard
    } else {
        delete root.dataset.wallpaperInk
        if (clockZoneLuma > 0.68 || scrimAlpha >= 0.18) {
            root.dataset.wallpaperGuard = 'on'
        } else {
            delete root.dataset.wallpaperGuard
        }
    }

    return {
        hue,
        chroma,
        avgLuma,
        clockZoneLuma,
        rawAvgLuma: rawAvg,
        rawClockZoneLuma: rawClock,
        polarity,
        scrimAlpha,
        accentColor,
    }
}

function restoreOklchSnapshotSync(): void {
    const meta = readAddonConfig().oklch
    if (!meta) {
        return
    }
    const brightness = readInlineBrightness()
    lastBrightness = brightness
    applySnapshotForBrightness(meta, brightness)
}

function watchBrightnessVar(): void {
    const observer = new MutationObserver(() => {
        const nextBrightness = readInlineBrightness()
        if (Math.abs(nextBrightness - lastBrightness) < 0.001) {
            return
        }
        lastBrightness = nextBrightness
        const cached = readAddonConfig().oklch
        if (!cached) {
            return
        }
        // Recompute directly from cached raw luminance with zero image refetch or canvas resampling
        const updated = applySnapshotForBrightness(cached, nextBrightness)
        globalThis.clearTimeout(persistTimer)
        persistTimer = globalThis.setTimeout(() => {
            setOklchSnapshot(updated, false)
        }, 80)
    })

    observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['style'],
    })
}

restoreOklchSnapshotSync()
watchBrightnessVar()

document.addEventListener('addon-background-applied', (event: Event) => {
    const detail = (event as CustomEvent<{ img?: HTMLImageElement; color?: string; clear?: boolean }>).detail
    if (!detail) {
        return
    }
    void import('./oklch-guard.ts').then((mod) => mod.analyzeBackgroundEvent(detail))
})
