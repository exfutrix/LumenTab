export interface OklchPaletteMeta {
    hue: number
    chroma: number
    avgLuma: number
    clockZoneLuma: number
    polarity: 'light' | 'dark'
    scrimAlpha: number
    accentColor: string
}

export const OKLCH_STORAGE_KEY = 'bonjourr-addon-oklch-v1'

function clamp(v: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, v))
}

function rgbToHue(r: number, g: number, b: number): { h: number; s: number; l: number } {
    const rn = r / 255
    const gn = g / 255
    const bn = b / 255
    const max = Math.max(rn, gn, bn)
    const min = Math.min(rn, gn, bn)
    const d = max - min
    const l = (max + min) / 2
    if (d === 0) return { h: 0, s: 0, l }
    const s = d / (1 - Math.abs(2 * l - 1))
    let h = 0
    if (max === rn) h = ((gn - bn) / d) % 6
    else if (max === gn) h = (bn - rn) / d + 2
    else h = (rn - gn) / d + 4
    h = Math.round(h * 60)
    if (h < 0) h += 360
    return { h, s, l }
}

function parseHexRgb(hex: string): [number, number, number] | null {
    const clean = hex.trim().replace(/^#/, '')
    if (/^[0-9a-fA-F]{3}$/.test(clean)) {
        return [
            parseInt(clean[0] + clean[0], 16),
            parseInt(clean[1] + clean[1], 16),
            parseInt(clean[2] + clean[2], 16),
        ]
    }
    if (/^[0-9a-fA-F]{6}$/.test(clean)) {
        return [
            parseInt(clean.slice(0, 2), 16),
            parseInt(clean.slice(2, 4), 16),
            parseInt(clean.slice(4, 6), 16),
        ]
    }
    return null
}

export function buildMetaFromRgb(r: number, g: number, b: number, clockLumaOverride?: number): OklchPaletteMeta {
    const { h, s } = rgbToHue(r, g, b)
    const avgLuma = Math.round(((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255) * 1000) / 1000
    const clockZoneLuma = Math.round(clamp(clockLumaOverride ?? avgLuma, 0, 1) * 1000) / 1000
    const chroma = Math.round(clamp(0.04 + s * 0.07, 0.04, 0.11) * 1000) / 1000
    const polarity: 'light' | 'dark' = avgLuma >= 0.58 ? 'light' : 'dark'
    const scrimAlpha = clockZoneLuma > 0.68
        ? Math.round((0.18 + Math.min(1, (clockZoneLuma - 0.68) / 0.32) * 0.08) * 1000) / 1000
        : 0
    return {
        hue: h,
        chroma,
        avgLuma,
        clockZoneLuma,
        polarity,
        scrimAlpha,
        accentColor: `oklch(0.740 ${chroma.toFixed(3)} ${h.toFixed(1)})`,
    }
}

export function extractOklchFromHex(hex: string): OklchPaletteMeta | null {
    const rgb = parseHexRgb(hex)
    if (!rgb) return null
    return buildMetaFromRgb(rgb[0], rgb[1], rgb[2])
}

export function extractOklchFromImage(img: HTMLImageElement, fallbackHex?: string): OklchPaletteMeta | null {
    try {
        const size = 32
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) return fallbackHex ? extractOklchFromHex(fallbackHex) : null

        ctx.drawImage(img, 0, 0, size, size)
        const { data } = ctx.getImageData(0, 0, size, size)

        const buckets = new Array<number>(12).fill(0)
        const hueSums = new Array<number>(12).fill(0)
        let weightSum = 0
        let satSum = 0
        let satWeight = 0
        let lumaSum = 0
        let lumaCount = 0
        let clockSum = 0
        let clockCount = 0

        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const idx = (y * size + x) * 4
                if (data[idx + 3] < 200) continue
                const r = data[idx]
                const g = data[idx + 1]
                const b = data[idx + 2]
                const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
                lumaSum += luma
                lumaCount++

                if (x >= 7 && x <= 24 && y >= 3 && y <= 16) {
                    clockSum += luma
                    clockCount++
                }

                const { h, s, l } = rgbToHue(r, g, b)
                if (s < 0.12 || l < 0.08 || l > 0.92) continue
                const bIdx = Math.floor(h / 30) % 12
                const w = s * (1 - Math.abs(l - 0.5))
                buckets[bIdx] += w
                hueSums[bIdx] += h * w
                weightSum += w
                satSum += s * w
                satWeight += w
            }
        }

        const avgLuma = Math.round((lumaCount > 0 ? lumaSum / lumaCount : 0.25) * 1000) / 1000
        const clockZoneLuma = Math.round((clockCount > 0 ? clockSum / clockCount : avgLuma) * 1000) / 1000
        let hue = 220
        let effSat = 0.35
        if (weightSum >= 0.4) {
            let bestIdx = 0
            for (let i = 1; i < 12; i++) {
                if (buckets[i] > buckets[bestIdx]) bestIdx = i
            }
            hue = Math.round((hueSums[bestIdx] / Math.max(0.001, buckets[bestIdx])) * 10) / 10
            effSat = satWeight > 0 ? satSum / satWeight : 0.35
        } else if (fallbackHex) {
            const fb = extractOklchFromHex(fallbackHex)
            if (fb) hue = fb.hue
        }

        const chroma = Math.round(clamp(0.04 + effSat * 0.07, 0.04, 0.11) * 1000) / 1000
        const polarity: 'light' | 'dark' = avgLuma >= 0.58 ? 'light' : 'dark'
        const scrimAlpha = clockZoneLuma > 0.68
            ? Math.round((0.18 + Math.min(1, (clockZoneLuma - 0.68) / 0.32) * 0.08) * 1000) / 1000
            : 0

        return {
            hue,
            chroma,
            avgLuma,
            clockZoneLuma,
            polarity,
            scrimAlpha,
            accentColor: `oklch(0.740 ${chroma.toFixed(3)} ${hue.toFixed(1)})`,
        }
    } catch {
        // Cross-origin image without CORS headers: fall back to average color hex
        return fallbackHex ? extractOklchFromHex(fallbackHex) : null
    }
}

export function applyOklchVisualTokens(meta: OklchPaletteMeta | null, persist = true): void {
    const root = document.documentElement
    if (!meta) {
        root.style.removeProperty('--addon-wp-hue')
        root.style.removeProperty('--addon-wp-chroma')
        root.style.removeProperty('--addon-scrim-alpha')
        root.style.removeProperty('--addon-accent-adaptive')
        delete root.dataset.wallpaperTone
        delete root.dataset.wallpaperGuard
        return
    }

    const chroma = clamp(meta.chroma, 0.04, 0.11)
    const hue = ((meta.hue % 360) + 360) % 360
    const scrim = clamp(meta.scrimAlpha, 0, 0.26)

    root.style.setProperty('--addon-wp-hue', hue.toFixed(1))
    root.style.setProperty('--addon-wp-chroma', chroma.toFixed(3))
    root.style.setProperty('--addon-scrim-alpha', scrim > 0 ? scrim.toFixed(3) : '0')
    root.style.setProperty('--addon-accent-adaptive', `oklch(0.740 ${chroma.toFixed(3)} ${hue.toFixed(1)})`)
    root.dataset.wallpaperTone = meta.polarity

    if (meta.clockZoneLuma > 0.68 || scrim >= 0.18) {
        root.dataset.wallpaperGuard = 'on'
    } else {
        delete root.dataset.wallpaperGuard
    }

    if (persist) {
        try {
            localStorage.setItem(OKLCH_STORAGE_KEY, JSON.stringify(meta))
        } catch {
            // Ignore private-mode storage restrictions
        }
    }
}

export function analyzeBackgroundEvent(detail: { img?: HTMLImageElement; color?: string }): OklchPaletteMeta | null {
    const meta = detail.img
        ? extractOklchFromImage(detail.img, detail.color)
        : detail.color
        ? extractOklchFromHex(detail.color)
        : null
    if (meta) {
        applyOklchVisualTokens(meta, true)
    }
    return meta
}
