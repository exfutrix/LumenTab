import { type OklchPaletteMeta, setOklchSnapshot } from './addon-store.ts'

export type { OklchPaletteMeta }

function clamp(v: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, v))
}

function srgbToLinear(channel: number): number {
    const c = clamp(channel, 0, 1)
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

export function rgbToOklch(
    r: number,
    g: number,
    b: number,
): { L: number; C: number; H: number; a: number; b: number } {
    const rl = srgbToLinear(r / 255)
    const gl = srgbToLinear(g / 255)
    const bl = srgbToLinear(b / 255)

    const l = 0.4122214708 * rl + 0.5363325363 * gl + 0.0514459929 * bl
    const m = 0.2119034982 * rl + 0.6806995451 * gl + 0.1073969566 * bl
    const s = 0.0883024619 * rl + 0.2817188376 * gl + 0.6299787005 * bl

    const l_ = Math.cbrt(l)
    const m_ = Math.cbrt(m)
    const s_ = Math.cbrt(s)

    const L = 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_
    const a = 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_
    const okB = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_

    const C = Math.hypot(a, okB)
    const H = C < 1e-6 ? 0 : ((Math.atan2(okB, a) * 180) / Math.PI + 360) % 360
    return { L, C, H, a, b: okB }
}

export function readCssBrightness(): number {
    if (typeof document === 'undefined') {
        return 1
    }
    const inline = document.documentElement.style.getPropertyValue('--brightness').trim()
    const raw = inline || getComputedStyle(document.documentElement).getPropertyValue('--brightness').trim()
    const value = Number.parseFloat(raw)
    return Number.isFinite(value) ? clamp(value, 0, 2) : 1
}

function round3(value: number): number {
    return Math.round(value * 1000) / 1000
}

function round1(value: number): number {
    return Math.round(value * 10) / 10
}

export function recomputeOklchForBrightness(meta: OklchPaletteMeta, brightness: number): OklchPaletteMeta {
    const mult = Number.isFinite(brightness) ? clamp(brightness, 0, 2) : 1
    const rawAvgLuma = round3(clamp(meta.rawAvgLuma ?? meta.avgLuma, 0, 1))
    const rawClockZoneLuma = round3(clamp(meta.rawClockZoneLuma ?? meta.clockZoneLuma, 0, 1))
    const avgLuma = round3(clamp(rawAvgLuma * mult, 0, 1))
    const clockZoneLuma = round3(clamp(rawClockZoneLuma * mult, 0, 1))
    const hue = round1(((meta.hue % 360) + 360) % 360)
    const chroma = round3(clamp(meta.chroma, 0.04, 0.11))
    const polarity: 'light' | 'dark' = avgLuma >= 0.58 ? 'light' : 'dark'
    const scrimAlpha = clockZoneLuma > 0.68 ? round3(0.18 + Math.min(1, (clockZoneLuma - 0.68) / 0.32) * 0.08) : 0

    return {
        hue,
        chroma,
        avgLuma,
        clockZoneLuma,
        rawAvgLuma,
        rawClockZoneLuma,
        polarity,
        scrimAlpha,
        accentColor: `oklch(0.740 ${chroma.toFixed(3)} ${hue.toFixed(1)})`,
    }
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

export function buildMetaFromRgb(
    r: number,
    g: number,
    b: number,
    clockLumaOverride?: number,
    brightness = 1,
): OklchPaletteMeta {
    const { C, H } = rgbToOklch(r, g, b)
    const rawAvgLuma = round3(clamp((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255, 0, 1))
    const rawClockZoneLuma = round3(clamp(clockLumaOverride ?? rawAvgLuma, 0, 1))
    const hue = round1(H)
    const chroma = round3(clamp(0.04 + (C / 0.22) * 0.07, 0.04, 0.11))

    return recomputeOklchForBrightness(
        {
            hue,
            chroma,
            avgLuma: rawAvgLuma,
            clockZoneLuma: rawClockZoneLuma,
            rawAvgLuma,
            rawClockZoneLuma,
            polarity: rawAvgLuma >= 0.58 ? 'light' : 'dark',
            scrimAlpha: 0,
            accentColor: `oklch(0.740 ${chroma.toFixed(3)} ${hue.toFixed(1)})`,
        },
        brightness,
    )
}

export function extractOklchFromHex(hex: string, brightness = readCssBrightness()): OklchPaletteMeta | null {
    const rgb = parseHexRgb(hex)
    if (!rgb) return null
    return buildMetaFromRgb(rgb[0], rgb[1], rgb[2], undefined, brightness)
}

let activeAnalyzeSeq = 0

function sampleImagePixels(
    img: HTMLImageElement,
    fallbackHex?: string,
    brightness = readCssBrightness(),
): { meta: OklchPaletteMeta | null; tainted: boolean } {
    try {
        const size = 32
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) return { meta: fallbackHex ? extractOklchFromHex(fallbackHex, brightness) : null, tainted: false }

        ctx.drawImage(img, 0, 0, size, size)
        const { data } = ctx.getImageData(0, 0, size, size)

        const buckets = new Array<number>(12).fill(0)
        const cosSums = new Array<number>(12).fill(0)
        const sinSums = new Array<number>(12).fill(0)
        const chromaSums = new Array<number>(12).fill(0)
        let weightSum = 0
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

                const { L, C, H } = rgbToOklch(r, g, b)
                if (C < 0.03 || L < 0.12 || L > 0.94) continue
                const bIdx = Math.floor(H / 30) % 12
                const w = C * (1 - Math.abs(L - 0.55))
                const rad = (H * Math.PI) / 180
                buckets[bIdx] += w
                cosSums[bIdx] += Math.cos(rad) * w
                sinSums[bIdx] += Math.sin(rad) * w
                chromaSums[bIdx] += C * w
                weightSum += w
            }
        }

        const rawAvgLuma = round3(clamp(lumaCount > 0 ? lumaSum / lumaCount : 0.25, 0, 1))
        const rawClockZoneLuma = round3(clamp(clockCount > 0 ? clockSum / clockCount : rawAvgLuma, 0, 1))
        let hue = 220
        let effChroma = 0.09
        if (weightSum >= 0.12) {
            let bestIdx = 0
            for (let i = 1; i < 12; i++) {
                if (buckets[i] > buckets[bestIdx]) bestIdx = i
            }
            const angle = Math.atan2(sinSums[bestIdx], cosSums[bestIdx])
            hue = round1(((angle * 180) / Math.PI + 360) % 360)
            effChroma = buckets[bestIdx] > 0 ? chromaSums[bestIdx] / buckets[bestIdx] : 0.09
        } else if (fallbackHex) {
            const fb = extractOklchFromHex(fallbackHex, brightness)
            if (fb) {
                hue = fb.hue
                effChroma = ((fb.chroma - 0.04) / 0.07) * 0.22
            }
        }

        const chroma = round3(clamp(0.04 + (effChroma / 0.22) * 0.07, 0.04, 0.11))
        return {
            meta: recomputeOklchForBrightness(
                {
                    hue,
                    chroma,
                    avgLuma: rawAvgLuma,
                    clockZoneLuma: rawClockZoneLuma,
                    rawAvgLuma,
                    rawClockZoneLuma,
                    polarity: rawAvgLuma >= 0.58 ? 'light' : 'dark',
                    scrimAlpha: 0,
                    accentColor: `oklch(0.740 ${chroma.toFixed(3)} ${hue.toFixed(1)})`,
                },
                brightness,
            ),
            tainted: false,
        }
    } catch {
        // Cross-origin image without CORS headers: fall back to average color hex
        return {
            meta: fallbackHex ? extractOklchFromHex(fallbackHex, brightness) : null,
            tainted: true,
        }
    }
}

export function extractOklchFromImage(
    img: HTMLImageElement,
    fallbackHex?: string,
    brightness = readCssBrightness(),
): OklchPaletteMeta | null {
    return sampleImagePixels(img, fallbackHex, brightness).meta
}

function probeCrossOriginImage(src: string, seq: number, fallbackHex?: string, hasImmediateMeta = false): void {
    const probe = new Image()
    probe.crossOrigin = 'anonymous'
    probe.decoding = 'async'
    probe.onload = (): void => {
        if (seq !== activeAnalyzeSeq) return
        const res = sampleImagePixels(probe, fallbackHex, readCssBrightness())
        if (!res.tainted && res.meta) {
            applyOklchVisualTokens(res.meta, true)
        }
    }
    probe.onerror = (): void => {
        if (seq !== activeAnalyzeSeq) return
        if (!hasImmediateMeta) {
            applyOklchVisualTokens(null, true)
        }
    }
    probe.src = src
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
        delete root.dataset.wallpaperInk
        if (persist) {
            setOklchSnapshot(null)
        }
        return
    }

    const chroma = clamp(meta.chroma, 0.04, 0.11)
    const hue = ((meta.hue % 360) + 360) % 360
    const scrim = clamp(meta.scrimAlpha, 0, 0.26)
    const useDarkInk = meta.avgLuma >= 0.76 && meta.clockZoneLuma >= 0.76

    root.style.setProperty('--addon-wp-hue', hue.toFixed(1))
    root.style.setProperty('--addon-wp-chroma', chroma.toFixed(3))
    root.style.setProperty('--addon-scrim-alpha', !useDarkInk && scrim > 0 ? scrim.toFixed(3) : '0')
    root.style.setProperty('--addon-accent-adaptive', `oklch(0.740 ${chroma.toFixed(3)} ${hue.toFixed(1)})`)
    root.dataset.wallpaperTone = meta.polarity

    if (useDarkInk) {
        root.dataset.wallpaperInk = 'dark'
        delete root.dataset.wallpaperGuard
    } else {
        delete root.dataset.wallpaperInk
        if (meta.clockZoneLuma > 0.68 || scrim >= 0.18) {
            root.dataset.wallpaperGuard = 'on'
        } else {
            delete root.dataset.wallpaperGuard
        }
    }

    if (persist) {
        setOklchSnapshot(meta)
    }
}

export function analyzeBackgroundEvent(
    detail: { img?: HTMLImageElement; color?: string; clear?: boolean },
): OklchPaletteMeta | null {
    const seq = ++activeAnalyzeSeq
    if (detail.clear) {
        applyOklchVisualTokens(null, true)
        return null
    }
    const brightness = readCssBrightness()
    if (detail.img) {
        const { meta, tainted } = sampleImagePixels(detail.img, detail.color, brightness)
        if (meta) {
            applyOklchVisualTokens(meta, true)
        }
        if (tainted) {
            const src = detail.img.currentSrc || detail.img.src
            if (detail.img.crossOrigin !== 'anonymous' && /^https?:\/\//i.test(src)) {
                probeCrossOriginImage(src, seq, detail.color, Boolean(meta))
            } else if (!meta) {
                applyOklchVisualTokens(null, true)
            }
        }
        return meta
    }
    const meta = detail.color ? extractOklchFromHex(detail.color, brightness) : null
    if (meta) {
        applyOklchVisualTokens(meta, true)
    }
    return meta
}
