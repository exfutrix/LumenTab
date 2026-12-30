const OKLCH_STORAGE_KEY = 'bonjourr-addon-oklch-v1'

interface StoredOklchMeta {
    hue?: number
    chroma?: number
    clockZoneLuma?: number
    scrimAlpha?: number
    polarity?: 'light' | 'dark'
}

function restoreOklchSnapshotSync(): void {
    try {
        const raw = localStorage.getItem(OKLCH_STORAGE_KEY)
        if (!raw) {
            return
        }
        const meta = JSON.parse(raw) as StoredOklchMeta
        if (typeof meta.hue !== 'number' || typeof meta.chroma !== 'number') {
            return
        }
        const root = document.documentElement
        const chroma = Math.max(0.04, Math.min(0.11, meta.chroma))
        const hue = ((meta.hue % 360) + 360) % 360
        const scrim = typeof meta.scrimAlpha === 'number' ? Math.max(0, Math.min(0.26, meta.scrimAlpha)) : 0

        root.style.setProperty('--addon-wp-hue', hue.toFixed(1))
        root.style.setProperty('--addon-wp-chroma', chroma.toFixed(3))
        root.style.setProperty('--addon-scrim-alpha', scrim > 0 ? scrim.toFixed(3) : '0')
        root.style.setProperty('--addon-accent-adaptive', `oklch(0.740 ${chroma.toFixed(3)} ${hue.toFixed(1)})`)

        if (meta.polarity === 'light' || meta.polarity === 'dark') {
            root.dataset.wallpaperTone = meta.polarity
        }
        if ((typeof meta.clockZoneLuma === 'number' && meta.clockZoneLuma > 0.68) || scrim >= 0.18) {
            root.dataset.wallpaperGuard = 'on'
        } else {
            delete root.dataset.wallpaperGuard
        }
    } catch {
        // Ignore storage errors
    }
}

restoreOklchSnapshotSync()

document.addEventListener('addon-background-applied', (event: Event) => {
    const detail = (event as CustomEvent<{ img?: HTMLImageElement; color?: string }>).detail
    if (!detail) {
        return
    }
    void import('./oklch-guard.ts').then((mod) => mod.analyzeBackgroundEvent(detail))
})
