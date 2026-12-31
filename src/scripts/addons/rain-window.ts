// @ts-types="./vendor/raindrop-fx/index.d.ts"
import type RaindropFX from './vendor/raindrop-fx/index.js'
// @ts-types="./vendor/raindrop-fx/index.d.ts"
import type { RaindropFxOptions } from './vendor/raindrop-fx/index.js'
import { mountRainCanvas, setRainActive } from './rain-canvas.ts'
import { addonText } from './addon-i18n.ts'

export type RainMode = 'off' | 'window'
export type RainDensity = 'light' | 'heavy'

interface WallpaperSource {
    url: string
    layer: HTMLElement
}

interface WindowSize {
    width: number
    height: number
    scale: number
}

interface RainPreset {
    spawnInterval: [number, number]
    spawnSize: [number, number]
    spawnLimit: number
    dropletsPerSeconds: number
    fallbackIntensity: number
}

const LIGHT_PRESET: RainPreset = {
    spawnInterval: [0.42, 0.78],
    spawnSize: [26, 48],
    spawnLimit: 260,
    dropletsPerSeconds: 36,
    fallbackIntensity: 0.38,
}

const HEAVY_PRESET: RainPreset = {
    spawnInterval: [0.08, 0.16],
    spawnSize: [40, 82],
    spawnLimit: 860,
    dropletsPerSeconds: 160,
    fallbackIntensity: 0.86,
}

const WINDOW_FADE_MS = 220
export const WALLPAPER_CROSSFADE_MS = 300
const CROSSFADE_UPLOAD_MIN_MS = 32
export const MAX_DECODED_CACHE = 5

export function mergePreloadQueue(
    existing: string[],
    incoming: string[],
    skip: ReadonlySet<string>,
    maxQueue = 4,
): string[] {
    const merged: string[] = []
    for (const url of [...incoming, ...existing]) {
        if (!url || skip.has(url) || merged.includes(url)) {
            continue
        }
        merged.push(url)
        if (merged.length >= maxQueue) {
            break
        }
    }
    return merged
}

export function putBoundedCache<T>(
    cache: Map<string, T>,
    key: string,
    value: T,
    maxSize = MAX_DECODED_CACHE,
): void {
    if (cache.has(key)) {
        cache.delete(key)
    }
    cache.set(key, value)
    while (cache.size > maxSize) {
        const oldest = cache.keys().next().value
        if (oldest === undefined) {
            break
        }
        cache.delete(oldest)
    }
}

export function computeCrossfadeAlpha(
    elapsedMs: number,
    durationMs = WALLPAPER_CROSSFADE_MS,
): number {
    if (!Number.isFinite(elapsedMs) || elapsedMs <= 0 || durationMs <= 0) {
        return 0
    }
    const t = Math.min(1, elapsedMs / durationMs)
    return 1 - (1 - t) ** 3
}

interface BackgroundCrossfade {
    from: HTMLCanvasElement
    to: HTMLCanvasElement
    startedAt: number
    lastUploadAt: number
    targetUrl: string
    targetSignature: string
}

// Sharp on scaled displays, with automatic downscaling under sustained frame drops
export const MAX_SCALE_FULL = 1.5
export const MAX_PIXELS_FULL = 2560 * 1440
export const MAX_SCALE_LOW = 1.0
export const MAX_PIXELS_LOW = 1920 * 1080

// Fixed simulation steps, so the rain falls at the same speed on every refresh rate
const STEP_SEC = 0.03
const STEPS_PER_MS = 165 / 1000
const MAX_STEPS_PER_FRAME = 6

// Power-saving frame rate caps: 50fps active, ~15fps while Spotlight/Notes/Settings are open
export const ACTIVE_FRAME_MS = 20
export const THROTTLED_FRAME_MS = 66

export type RainQualityTier = 0 | 1 | 2

export interface RainPerfState {
    tier: RainQualityTier
    samples: number[]
    slowCount: number
    consecutiveSpikes: number
    lastDowngradeAt: number
}

const PERF_WINDOW = 30
const PERF_SLOW_THRESHOLD = 18
const PERF_SPIKE_DOWNGRADE_STREAK = 4
const PERF_COOLDOWN_MS = 4000
const PERF_TAB_SPIKE_MS = 500
const PERF_SLOW_FACTOR = 1.8
const WALLPAPER_WAIT_MS = 3500

export function createRainPerfState(startedAt = 0): RainPerfState {
    return {
        tier: 0,
        samples: [],
        slowCount: 0,
        consecutiveSpikes: 0,
        lastDowngradeAt: startedAt,
    }
}

export function stepRainPerfState(
    state: RainPerfState,
    elapsedMs: number,
    nowMs: number,
    throttled: boolean,
    frameBudgetMs = ACTIVE_FRAME_MS,
): RainQualityTier | null {
    if (throttled || state.tier >= 2 || !Number.isFinite(elapsedMs) || elapsedMs <= 0) {
        return null
    }

    let isSlow = 0
    if (elapsedMs > PERF_TAB_SPIKE_MS) {
        state.consecutiveSpikes += 1
        // Ignore a single isolated tab-switch/GC pause; sustained >500ms frames indicate severe slowness
        if (state.consecutiveSpikes === 1) {
            return null
        }
        isSlow = 1
        if (
            state.consecutiveSpikes >= PERF_SPIKE_DOWNGRADE_STREAK &&
            nowMs - state.lastDowngradeAt >= PERF_COOLDOWN_MS
        ) {
            state.tier = (state.tier + 1) as RainQualityTier
            state.samples.length = 0
            state.slowCount = 0
            state.consecutiveSpikes = 0
            state.lastDowngradeAt = nowMs
            return state.tier
        }
    } else {
        state.consecutiveSpikes = 0
        isSlow = elapsedMs > frameBudgetMs * PERF_SLOW_FACTOR ? 1 : 0
    }

    state.samples.push(isSlow)
    state.slowCount += isSlow
    if (state.samples.length > PERF_WINDOW) {
        state.slowCount -= state.samples.shift() ?? 0
    }

    if (
        state.samples.length >= PERF_WINDOW &&
        state.slowCount >= PERF_SLOW_THRESHOLD &&
        nowMs - state.lastDowngradeAt >= PERF_COOLDOWN_MS
    ) {
        state.tier = (state.tier + 1) as RainQualityTier
        state.samples.length = 0
        state.slowCount = 0
        state.consecutiveSpikes = 0
        state.lastDowngradeAt = nowMs
        return state.tier
    }

    return null
}

type RaindropCtor = new (options: RaindropFxOptions) => RaindropFX

let mounted = false
let canvasEl: HTMLCanvasElement | null = null
let fx: RaindropFX | null = null
let fxReady: Promise<void> | undefined
let RaindropFXClass: RaindropCtor | undefined
let raindropLoad: Promise<RaindropCtor | undefined> | undefined
let windowBroken = false
let mode: RainMode = 'off'
let density: RainDensity = 'light'
let statusText = ''
let reducedMotion = false
let applySeq = 0
let refreshTimer: ReturnType<typeof setTimeout> | undefined
let hideTimer: ReturnType<typeof setTimeout> | undefined
let wallpaperWaitTimer: ReturnType<typeof setTimeout> | undefined
const decodedCache = new Map<string, Promise<HTMLImageElement>>()
let preloadQueue: string[] = []
let preloadPumpRunning = false
let preloadPumpTimer: ReturnType<typeof setTimeout> | undefined
let paintedBackground = ''
let lastPaintedCanvas: HTMLCanvasElement | null = null
let lastPaintedUrl = ''
let crossfadeCanvas: HTMLCanvasElement | null = null
let activeCrossfade: BackgroundCrossfade | null = null
let rafId = 0
let lastFrame = 0
let pendingSteps = 0
let throttled = false
let settingsObserved = false
const perfState = createRainPerfState(0)

export function mountRainScene(): void {
    if (mounted) {
        return
    }

    mounted = true
    mountRainCanvas()
    reducedMotion = globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches
    bindRainScene()
}

export function setRainScene(nextMode: RainMode, nextDensity: RainDensity): void {
    mode = nextMode
    density = nextDensity
    void syncRainScene()
}

export function getRainStatus(): string {
    return statusText
}

function bindRainScene(): void {
    const motion = globalThis.matchMedia('(prefers-reduced-motion: reduce)')
    motion.addEventListener('change', (event) => {
        reducedMotion = event.matches
        void syncRainScene()
    })

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            applySeq++
            stopLoop()
            return
        }

        void syncRainScene()
    })

    globalThis.addEventListener('resize', () => {
        scheduleRefresh()
    }, { passive: true })

    const media = document.getElementById('background-media')
    const wrapper = document.getElementById('background-wrapper')

    if (media) {
        const mediaObserver = new MutationObserver(() => {
            if (shouldShowRain()) {
                const nextUrl = readWallpaperSource()?.url ?? ''
                if (nextUrl && nextUrl !== lastPaintedUrl) {
                    globalThis.clearTimeout(refreshTimer)
                    void syncRainScene()
                    return
                }
            }
            scheduleRefresh(16)
        })
        mediaObserver.observe(media, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['class', 'style'],
        })
    }

    document.addEventListener('addon-background-preload', (event: Event) => {
        const detail = (event as CustomEvent<{ url?: string; urls?: string[] }>).detail
        const urls = Array.isArray(detail?.urls) ? detail.urls : detail?.url ? [detail.url] : []
        if (urls.length === 0) {
            return
        }
        enqueuePreloadUrls(urls, 40)
    })

    if (wrapper) {
        const wrapperObserver = new MutationObserver(() => {
            scheduleRefresh()
        })
        wrapperObserver.observe(wrapper, {
            attributes: true,
            attributeFilter: ['data-type', 'class'],
        })
    }

    // Blur and brightness are custom properties on <html>
    let lastObservedBlur = document.documentElement.style.getPropertyValue('--blur')
    let lastObservedBrightness = document.documentElement.style.getPropertyValue('--brightness')
    const styleObserver = new MutationObserver(() => {
        const nextBlur = document.documentElement.style.getPropertyValue('--blur')
        const nextBrightness = document.documentElement.style.getPropertyValue('--brightness')
        if (nextBlur === lastObservedBlur && nextBrightness === lastObservedBrightness) {
            return
        }
        lastObservedBlur = nextBlur
        lastObservedBrightness = nextBrightness
        scheduleRefresh(140)
    })
    styleObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['style'],
    })

    // Throttle WebGL2 frame rate while Spotlight, Notes, or Settings drawer covers the viewport
    const bodyObserver = new MutationObserver(() => {
        syncThrottleState()
        observeSettingsDrawer()
    })
    bodyObserver.observe(document.body, {
        attributes: true,
        attributeFilter: ['class'],
    })
    observeSettingsDrawer()
    syncThrottleState()
}

function observeSettingsDrawer(): void {
    if (settingsObserved) {
        return
    }
    const settings = document.getElementById('settings')
    if (!settings) {
        return
    }
    settingsObserved = true
    const observer = new MutationObserver(() => {
        syncThrottleState()
    })
    observer.observe(settings, {
        attributes: true,
        attributeFilter: ['class'],
    })
}

function isOverlayThrottled(): boolean {
    return document.body.classList.contains('addon-search-open') ||
        document.body.classList.contains('addon-notes-open') ||
        !!document.getElementById('settings')?.classList.contains('shown')
}

function syncThrottleState(): void {
    const next = isOverlayThrottled()
    if (throttled && !next) {
        // Avoid simulation step burst when leaving throttled mode
        lastFrame = 0
    }
    throttled = next
}

function scheduleRefresh(delayMs = 140): void {
    if (!shouldShowRain()) {
        return
    }

    globalThis.clearTimeout(refreshTimer)
    refreshTimer = globalThis.setTimeout(() => {
        void syncRainScene()
    }, delayMs)
}

function windowIsCovering(): boolean {
    return document.body.classList.contains('addon-rain-window') &&
        !!canvasEl?.classList.contains('is-visible')
}

async function syncRainScene(): Promise<void> {
    const seq = ++applySeq
    const wantsRain = shouldShowRain()

    if (!wantsRain || reducedMotion) {
        clearWallpaperWaitTimer()
        stopWindow()
        setRainActive(false)
        publishStatus(
            reducedMotion && wantsRain ? addonText('已按减少动态关闭雨效', 'Rain paused for reduced motion') : '',
        )
        return
    }

    if (document.hidden) {
        stopLoop()
        return
    }

    const preset = density === 'heavy' ? HEAVY_PRESET : LIGHT_PRESET

    // The photo is often still loading on a new tab. Wait briefly, then fall back to 2D fine rain.
    if (!windowBroken && wallpaperPending()) {
        if (wallpaperWaitTimer === undefined) {
            wallpaperWaitTimer = globalThis.setTimeout(() => {
                wallpaperWaitTimer = undefined
                if (shouldShowRain() && !reducedMotion && !windowBroken && wallpaperPending()) {
                    stopWindow()
                    setRainActive(true, preset.fallbackIntensity)
                    publishStatus(addonText('壁纸加载超时，已用细雨', 'Wallpaper timed out, using light rain'))
                }
            }, WALLPAPER_WAIT_MS)
        }
        return
    }

    clearWallpaperWaitTimer()
    const windowReady = await tryStartWindow(preset, seq)
    if (seq !== applySeq) {
        return
    }

    if (windowReady) {
        setRainActive(false)
        if (perfState.tier === 1) {
            publishStatus(addonText('已自动降画质以保持流畅', 'Lowered quality for smooth FPS'))
        } else {
            publishStatus('')
        }
        return
    }

    stopWindow()
    setRainActive(true, preset.fallbackIntensity)
    publishStatus(
        perfState.tier >= 2
            ? addonText('检测到掉帧，已回退省电细雨', 'Frame drops detected, switched to 2D rain')
            : addonText('当前壁纸无法折射，已用细雨', 'Refraction unavailable, using 2D rain'),
    )
}

function shouldShowRain(): boolean {
    return mode === 'window'
}

// Every await is followed by a sequence check: a newer call owns the scene from then on
async function tryStartWindow(preset: RainPreset, seq: number): Promise<boolean> {
    const source = readWallpaperSource()
    if (windowBroken || !source) {
        return false
    }

    try {
        const image = await loadWallpaperImage(source.url)
        if (seq !== applySeq) {
            return false
        }

        const size = windowSize()
        const signature = backgroundSignature(source, size)
        const RaindropFX = await loadRaindropClass()
        if (seq !== applySeq || !RaindropFX) {
            return false
        }

        if (!fx) {
            const initialCanvas = paintWallpaper(source, image, size)
            createWindow(RaindropFX, initialCanvas, size)
            lastPaintedCanvas = initialCanvas
            lastPaintedUrl = source.url
            paintedBackground = signature
            activeCrossfade = null
        }

        await fxReady
        if (seq !== applySeq || !fx) {
            return false
        }

        applyPreset(fx, preset, size.scale)

        if (signature !== paintedBackground) {
            const nextCanvas = paintWallpaper(source, image, size)
            const shouldCrossfade = windowIsCovering() &&
                !reducedMotion &&
                !!lastPaintedCanvas &&
                lastPaintedCanvas.width === size.width &&
                lastPaintedCanvas.height === size.height &&
                source.url !== lastPaintedUrl

            if (shouldCrossfade && lastPaintedCanvas) {
                let from = lastPaintedCanvas
                if (
                    activeCrossfade &&
                    crossfadeCanvas &&
                    crossfadeCanvas.width === size.width &&
                    crossfadeCanvas.height === size.height
                ) {
                    const snapshot = document.createElement('canvas')
                    snapshot.width = size.width
                    snapshot.height = size.height
                    const sctx = snapshot.getContext('2d')
                    if (sctx) {
                        sctx.drawImage(crossfadeCanvas, 0, 0)
                        from = snapshot
                    }
                }
                activeCrossfade = {
                    from,
                    to: nextCanvas,
                    startedAt: performance.now(),
                    lastUploadAt: 0,
                    targetUrl: source.url,
                    targetSignature: signature,
                }
                lastPaintedUrl = source.url
                paintedBackground = signature
            } else {
                activeCrossfade = null
                updateWindow(fx, nextCanvas, size)
                lastPaintedCanvas = nextCanvas
                lastPaintedUrl = source.url
                paintedBackground = signature
            }
        }

        globalThis.clearTimeout(hideTimer)
        startLoop()
        enqueuePreloadUrls(readStoredUpcomingUrls(), 40)

        if (windowIsCovering()) {
            return true
        }

        await waitFrames(4)
        if (seq !== applySeq) {
            return false
        }

        canvasEl?.classList.add('is-visible')
        await waitMs(WINDOW_FADE_MS + 40)
        if (seq !== applySeq || !canvasEl) {
            return false
        }

        document.body.classList.add('addon-rain-window')
        return true
    } catch {
        return false
    }
}

function createWindow(RaindropFX: RaindropCtor, background: HTMLCanvasElement, size: WindowSize): void {
    const host = document.getElementById('background-wrapper') ?? document.body
    const canvas = document.createElement('canvas')
    canvas.id = 'addon-rain-window'
    canvas.setAttribute('aria-hidden', 'true')
    canvas.width = size.width
    canvas.height = size.height
    canvas.addEventListener('webglcontextlost', dropWindow)
    host.appendChild(canvas)
    canvasEl = canvas

    try {
        fx = new RaindropFX({
            canvas,
            width: size.width,
            height: size.height,
            background,
            mist: false,
            backgroundBlurSteps: 1,
        })
    } catch (error) {
        dropWindow()
        throw error
    }

    fxReady = fx.renderer.loadAssets().catch(dropWindow)
}

// The library stays out of the startup bundle until a rain window actually needs it
function loadRaindropClass(): Promise<RaindropCtor | undefined> {
    if (RaindropFXClass) {
        return Promise.resolve(RaindropFXClass)
    }

    if (raindropLoad) {
        return raindropLoad
    }

    raindropLoad = new Promise((resolve) => {
        const existing = readRaindropClass()
        if (existing) {
            RaindropFXClass = existing
            resolve(existing)
            return
        }

        const script = document.createElement('script')
        script.src = raindropScriptUrl()
        script.async = true
        script.onload = () => {
            const loaded = readRaindropClass()
            RaindropFXClass = loaded
            if (!loaded) {
                raindropLoad = undefined
            }
            resolve(loaded)
        }
        script.onerror = () => {
            raindropLoad = undefined
            resolve(undefined)
        }
        document.head.appendChild(script)
    })

    return raindropLoad
}

function readRaindropClass(): RaindropCtor | undefined {
    const loaded = (globalThis as typeof globalThis & { RaindropFX?: RaindropCtor }).RaindropFX
    return typeof loaded === 'function' ? loaded : undefined
}

function raindropScriptUrl(): string {
    const runtime = globalThis.chrome?.runtime
    if (runtime?.id && runtime.getURL) {
        return runtime.getURL('src/scripts/raindrop-fx.js')
    }

    return 'src/scripts/raindrop-fx.js'
}

// Without a usable GL context the page falls back to 2D rain until the next tab
function dropWindow(): void {
    windowBroken = true
    stopLoop()
    globalThis.clearTimeout(preloadPumpTimer)
    preloadPumpTimer = undefined
    document.body.classList.remove('addon-rain-window')
    canvasEl?.remove()
    canvasEl = null
    fx = null
    activeCrossfade = null
    lastPaintedCanvas = null
    lastPaintedUrl = ''
    crossfadeCanvas = null
    void syncRainScene()
}

function blendCanvases(from: HTMLCanvasElement, to: HTMLCanvasElement, alpha: number): HTMLCanvasElement {
    if (!crossfadeCanvas) {
        crossfadeCanvas = document.createElement('canvas')
    }
    if (crossfadeCanvas.width !== to.width || crossfadeCanvas.height !== to.height) {
        crossfadeCanvas.width = to.width
        crossfadeCanvas.height = to.height
    }
    const ctx = crossfadeCanvas.getContext('2d')
    if (!ctx) {
        return to
    }
    ctx.globalAlpha = 1
    ctx.drawImage(from, 0, 0)
    ctx.globalAlpha = alpha
    ctx.drawImage(to, 0, 0)
    ctx.globalAlpha = 1
    return crossfadeCanvas
}

function stepBackgroundCrossfade(rain: RaindropFX, now: number): void {
    if (!activeCrossfade) {
        return
    }
    const alpha = computeCrossfadeAlpha(now - activeCrossfade.startedAt, WALLPAPER_CROSSFADE_MS)
    if (alpha >= 1) {
        const finished = activeCrossfade
        activeCrossfade = null
        lastPaintedCanvas = finished.to
        lastPaintedUrl = finished.targetUrl
        paintedBackground = finished.targetSignature
        void rain.setBackground(finished.to)
        return
    }
    if (now - activeCrossfade.lastUploadAt < CROSSFADE_UPLOAD_MIN_MS) {
        return
    }
    activeCrossfade.lastUploadAt = now
    const blended = blendCanvases(activeCrossfade.from, activeCrossfade.to, alpha)
    void rain.setBackground(blended)
}

// Resizing clears the canvas, so a frame is drawn in the same task to avoid a black flash
function updateWindow(rain: RaindropFX, background: HTMLCanvasElement, size: WindowSize): void {
    if (canvasEl?.width !== size.width || canvasEl.height !== size.height) {
        rain.resize(size.width, size.height)
    }

    void rain.setBackground(background)
    rain.renderer.render(rain.simulator.raindrops, { dt: 0, total: performance.now() / 1000 })
}

function applyPreset(rain: RaindropFX, preset: RainPreset, scale: number): void {
    const densityFactor = perfState.tier >= 1 ? 0.7 : 1
    rain.options.spawnInterval = preset.spawnInterval
    rain.options.spawnLimit = Math.max(80, Math.round(preset.spawnLimit * densityFactor))
    rain.options.dropletsPerSeconds = Math.max(16, Math.round(preset.dropletsPerSeconds * densityFactor))
    rain.options.spawnSize = [preset.spawnSize[0] * scale, preset.spawnSize[1] * scale]
    rain.options.dropletSize = [10 * scale, 30 * scale]
    rain.options.trailDistance = [20 * scale, 30 * scale]
    rain.options.gravity = 2400 * scale
    rain.options.evaporate = 10 * scale * scale
}

function windowSize(): WindowSize {
    const viewWidth = Math.max(1, globalThis.innerWidth)
    const viewHeight = Math.max(1, globalThis.innerHeight)
    const maxPixels = perfState.tier >= 1 ? MAX_PIXELS_LOW : MAX_PIXELS_FULL
    const maxScale = perfState.tier >= 1 ? MAX_SCALE_LOW : MAX_SCALE_FULL
    const budget = Math.sqrt(maxPixels / (viewWidth * viewHeight))
    const scale = Math.max(1, Math.min(globalThis.devicePixelRatio || 1, maxScale, budget))

    return {
        width: Math.round(viewWidth * scale),
        height: Math.round(viewHeight * scale),
        scale,
    }
}

function startLoop(): void {
    if (rafId || document.hidden) {
        return
    }

    lastFrame = 0
    pendingSteps = 0
    perfState.samples.length = 0
    perfState.slowCount = 0
    perfState.consecutiveSpikes = 0
    perfState.lastDowngradeAt = performance.now()
    syncThrottleState()
    rafId = requestAnimationFrame(renderFrame)
}

function stopLoop(): void {
    cancelAnimationFrame(rafId)
    rafId = 0
}

function renderFrame(now: number): void {
    if (!fx) {
        rafId = 0
        return
    }

    rafId = requestAnimationFrame(renderFrame)

    if (lastFrame === 0) {
        lastFrame = now
        return
    }

    const minFrameMs = throttled && !activeCrossfade ? THROTTLED_FRAME_MS : ACTIVE_FRAME_MS
    const elapsed = now - lastFrame
    if (elapsed < minFrameMs) {
        return
    }

    lastFrame = now
    if (!activeCrossfade) {
        const downgraded = stepRainPerfState(perfState, elapsed, now, throttled, ACTIVE_FRAME_MS)
        if (downgraded === 1) {
            publishStatus(addonText('已自动降画质以保持流畅', 'Lowered quality for smooth FPS'))
            scheduleRefresh()
        } else if (downgraded === 2) {
            dropWindow()
            return
        }
    }

    pendingSteps = Math.min(MAX_STEPS_PER_FRAME, pendingSteps + elapsed * STEPS_PER_MS)

    const steps = Math.floor(pendingSteps)
    const total = now / 1000
    pendingSteps -= steps

    for (let i = 0; i < steps; i++) {
        fx.simulator.update({ dt: STEP_SEC, total })
    }

    stepBackgroundCrossfade(fx, now)
    fx.renderer.render(fx.simulator.raindrops, { dt: STEP_SEC * steps, total })
}

function uncoverWallpaper(): void {
    document.body.classList.remove('addon-rain-window')
    canvasEl?.classList.remove('is-visible')
}

function stopWindow(): void {
    uncoverWallpaper()
    globalThis.clearTimeout(hideTimer)
    globalThis.clearTimeout(preloadPumpTimer)
    preloadPumpTimer = undefined

    if (document.hidden || reducedMotion) {
        stopLoop()
        return
    }

    hideTimer = globalThis.setTimeout(stopLoop, WINDOW_FADE_MS)
}

function waitMs(ms: number): Promise<void> {
    return new Promise((resolve) => {
        globalThis.setTimeout(resolve, ms)
    })
}

function waitFrames(count: number): Promise<void> {
    return new Promise((resolve) => {
        const step = (left: number): void => {
            if (left <= 0) {
                resolve()
                return
            }

            globalThis.requestAnimationFrame(() => {
                step(left - 1)
            })
        }

        step(count)
    })
}

function wallpaperPending(): boolean {
    const type = document.getElementById('background-wrapper')?.dataset.type
    if (type === 'color' || type === 'videos') {
        return false
    }

    return !readWallpaperSource()
}

function readWallpaperSource(): WallpaperSource | null {
    const wrapper = document.getElementById('background-wrapper')
    if (!wrapper || wrapper.dataset.type === 'color') {
        return null
    }

    const media = document.getElementById('background-media')
    if (!media) {
        return null
    }

    const visible = [...media.children].find((child) => {
        return child instanceof HTMLElement && !child.classList.contains('hiding')
    })

    if (!(visible instanceof HTMLElement) || !visible.classList.contains('background-image')) {
        return null
    }

    const match = visible.style.backgroundImage.match(/url\((['"]?)(.*?)\1\)/)
    const url = match?.[2]?.trim()
    return url ? { url, layer: visible } : null
}

function backgroundSignature(source: WallpaperSource, size: WindowSize): string {
    const style = getComputedStyle(source.layer)
    return [
        source.url,
        size.width,
        size.height,
        style.backgroundPosition,
        readCssNumber('--brightness', 0.8),
        readCssNumber('--blur', 15),
    ].join('|')
}

function paintWallpaper(source: WallpaperSource, image: HTMLImageElement, size: WindowSize): HTMLCanvasElement {
    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height

    const ctx = canvas.getContext('2d')
    if (!ctx) {
        throw new Error('wallpaper canvas unavailable')
    }

    const brightness = readCssNumber('--brightness', 0.8)
    const blurPx = Math.max(0, readCssNumber('--blur', 15)) * size.scale
    const style = getComputedStyle(source.layer)
    const cover = Math.max(size.width / image.naturalWidth, size.height / image.naturalHeight) * 1.1
    const drawWidth = image.naturalWidth * cover
    const drawHeight = image.naturalHeight * cover
    const x = positionOffset(style.backgroundPositionX, size.width, drawWidth, size.scale)
    const y = positionOffset(style.backgroundPositionY, size.height, drawHeight, size.scale)

    ctx.filter = blurPx > 0 ? `blur(${blurPx}px) brightness(${brightness})` : `brightness(${brightness})`
    ctx.drawImage(image, x, y, drawWidth, drawHeight)
    return canvas
}

function positionOffset(value: string, view: number, draw: number, scale: number): number {
    if (value.endsWith('%')) {
        return (view - draw) * (Number.parseFloat(value) / 100)
    }

    if (value.endsWith('px')) {
        return Number.parseFloat(value) * scale
    }

    return (view - draw) / 2
}

function readStoredUpcomingUrls(): string[] {
    const rawList = document.documentElement.dataset.addonNextBgs
    if (rawList) {
        try {
            const parsed = JSON.parse(rawList)
            if (Array.isArray(parsed)) {
                return parsed.filter((item): item is string => typeof item === 'string' && item.length > 0)
            }
        } catch {
            // Fall through to single URL fallback
        }
    }
    const single = document.documentElement.dataset.addonNextBg
    return single ? [single] : []
}

function enqueuePreloadUrls(urls: string[], delayMs = 40): void {
    const skip = new Set<string>([...decodedCache.keys()])
    if (lastPaintedUrl) {
        skip.add(lastPaintedUrl)
    }
    preloadQueue = mergePreloadQueue(preloadQueue, urls, skip, 4)
    if (
        !shouldShowRain() ||
        windowBroken ||
        reducedMotion ||
        document.hidden ||
        preloadQueue.length === 0 ||
        preloadPumpRunning ||
        preloadPumpTimer !== undefined
    ) {
        return
    }

    preloadPumpTimer = globalThis.setTimeout(() => {
        preloadPumpTimer = undefined
        void pumpPreloadQueue()
    }, delayMs)
}

async function pumpPreloadQueue(): Promise<void> {
    if (preloadPumpRunning) {
        return
    }
    preloadPumpRunning = true
    try {
        while (
            preloadQueue.length > 0 &&
            shouldShowRain() &&
            !windowBroken &&
            !reducedMotion &&
            !document.hidden
        ) {
            const next = preloadQueue.shift()
            if (!next || next === lastPaintedUrl || decodedCache.has(next)) {
                continue
            }
            await loadWallpaperImage(next).catch(() => {})
        }
    } finally {
        preloadPumpRunning = false
    }
}

// Keeps recent wallpapers decoded in memory so switching feels instant
function loadWallpaperImage(url: string): Promise<HTMLImageElement> {
    const existing = decodedCache.get(url)
    if (existing) {
        putBoundedCache(decodedCache, url, existing)
        return existing
    }

    const load = decodeWallpaper(url)
    putBoundedCache(decodedCache, url, load)
    load.catch(() => {
        if (decodedCache.get(url) === load) {
            decodedCache.delete(url)
        }
    })

    return load
}

async function decodeWallpaper(url: string): Promise<HTMLImageElement> {
    const remote = /^https?:/i.test(url) && !url.startsWith(location.origin)
    const image = new Image()

    if (remote) {
        const objectUrl = URL.createObjectURL(await fetchWallpaper(url))
        try {
            image.src = objectUrl
            await image.decode()
        } finally {
            URL.revokeObjectURL(objectUrl)
        }
    } else {
        image.src = url
        await image.decode()
    }

    return image
}

// The cached copy may come from a CSS request without CORS headers, so retry past the cache
async function fetchWallpaper(url: string): Promise<Blob> {
    try {
        return await requestWallpaper(url, 'default')
    } catch {
        return await requestWallpaper(url, 'no-cache')
    }
}

async function requestWallpaper(url: string, cache: RequestCache): Promise<Blob> {
    const response = await fetch(url, { mode: 'cors', credentials: 'omit', cache })
    if (!response.ok) {
        throw new Error('wallpaper fetch failed')
    }

    return await response.blob()
}

function readCssNumber(name: string, fallback: number): number {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
    const value = Number.parseFloat(raw)
    return Number.isFinite(value) ? value : fallback
}

function clearWallpaperWaitTimer(): void {
    if (wallpaperWaitTimer !== undefined) {
        globalThis.clearTimeout(wallpaperWaitTimer)
        wallpaperWaitTimer = undefined
    }
}

function publishStatus(text: string): void {
    statusText = text
    document.dispatchEvent(new Event('addon-rain-status'))
}
