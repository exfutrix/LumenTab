import {
    disposeAll,
    isAudioPlaying,
    pauseAll,
    setTrackVolume,
    type SoundId,
    syncActiveTracks,
} from './ambient-audio.ts'
import {
    getRainStatus,
    mountRainScene,
    type RainDensity,
    type RainMode,
    setRainScene,
    weatherRainDensity,
} from './rain-window.ts'
import { getWeatherWallpaperStatus, mountWeatherWallpaper, setWeatherWallpaperFollow } from './weather-wallpaper.ts'

export interface SoundscapePreset {
    id: string
    label: string
    tracks: Partial<Record<SoundId, number>>
}

export const SOUNDSCAPE_PRESETS: readonly SoundscapePreset[] = [
    { id: 'rain-campfire', label: '雨夜营火', tracks: { 'light-rain': 0.45, campfire: 0.35 } },
    { id: 'mountain-stream', label: '山间溪林', tracks: { jungle: 0.3, river: 0.4, droplets: 0.2 } },
    { id: 'ocean-drizzle', label: '听海微雨', tracks: { waves: 0.45, 'rain-on-leaves': 0.3 } },
    { id: 'morning-rain', label: '清晨细雨', tracks: { 'light-rain': 0.35, droplets: 0.25, jungle: 0.2 } },
]

export const DEFAULT_POMODORO_AUTO_AUDIO = false

interface SoundscapePrefs {
    rainMode: RainMode
    rainDensity: RainDensity
    tracks: Record<SoundId, number>
    pomodoroAutoAudio: boolean
    lastPresetId: string
}

const STORAGE_KEY = 'bonjourr-addon-soundscape'
const SOUND_LIST: Array<{ id: SoundId; label: string }> = [
    { id: 'river', label: '河流' },
    { id: 'waves', label: '波浪' },
    { id: 'campfire', label: '篝火' },
    { id: 'droplets', label: '水滴' },
    { id: 'jungle', label: '丛林' },
    { id: 'light-rain', label: '小雨' },
    { id: 'rain-on-leaves', label: '雨打树叶' },
]
const RAIN_MODES: Array<{ id: RainMode; label: string }> = [
    { id: 'off', label: '关' },
    { id: 'window', label: '雨窗' },
    { id: 'weather', label: '跟随天气' },
]

const prefs = readPrefs()
let initialized = false
let panelOpen = false
let playing = false
let autoStartedByPomodoro = false
let audioSeq = 0
let persistTimer: ReturnType<typeof setTimeout> | undefined

export function initSoundscape(): void {
    if (initialized) {
        return
    }
    initialized = true
    mountSoundscape()
    mountRainScene()
    mountWeatherWallpaper()
    document.addEventListener('addon-weather-condition', applyRainScene)
    syncRainVisual()
    syncChrome()
}

export function toggleSoundscapePanel(forceOpen?: boolean): void {
    initSoundscape()
    setPanelOpen(forceOpen ?? !panelOpen)
}

export function runSoundscapeCommand(type: string, value?: string): void {
    initSoundscape()
    if (type === 'toggle') {
        setPanelOpen(!panelOpen)
        return
    }
    if (type === 'mute') {
        if (playing) {
            audioSeq++
            playing = false
            autoStartedByPomodoro = false
            pauseAll()
            syncChrome()
        }
        return
    }
    if (type === 'preset' && value) {
        void applyPreset(value, false)
        return
    }
    if (type === 'rain' && (value === 'off' || value === 'window' || value === 'weather')) {
        prefs.rainMode = value
        persistPrefs()
        syncRainVisual()
        syncChrome()
        if (panelOpen) {
            placePanel()
        }
    }
}

export function handlePomodoroAudio(action: 'start' | 'stop'): void {
    initSoundscape()
    if (action === 'start') {
        if (!prefs.pomodoroAutoAudio || playing) {
            return
        }
        if (!hasConfiguredTracks()) {
            const preset = SOUNDSCAPE_PRESETS.find((item) => item.id === prefs.lastPresetId) ?? SOUNDSCAPE_PRESETS[0]
            applyPresetToTracks(preset)
            persistPrefs()
        }
        const seq = ++audioSeq
        void syncActiveTracks(prefs.tracks).then((ok) => {
            if (seq !== audioSeq) {
                return
            }
            playing = ok
            autoStartedByPomodoro = ok
            syncChrome()
        })
        return
    }

    if (autoStartedByPomodoro && playing) {
        autoStartedByPomodoro = false
        audioSeq++
        playing = false
        pauseAll()
        syncChrome()
    }
}

function mountSoundscape(): void {
    const dock = document.getElementById('addon-widget-dock')
    let button = document.getElementById('addon-soundscape-toggle') as HTMLButtonElement | null
    if (!button && dock) {
        button = document.createElement('button')
        button.type = 'button'
        button.id = 'addon-soundscape-toggle'
        button.className = 'is-available'
        button.title = '声场'
        button.setAttribute('aria-label', '声场')
        button.setAttribute('aria-expanded', 'false')
        button.innerHTML =
            '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 9.2v5.6h3.1L12 18.4V5.6L7.6 9.2H4.5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M15.2 9.1a3.4 3.4 0 0 1 0 5.8M17.6 7a6.2 6.2 0 0 1 0 10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>'
        dock.appendChild(button)
        button.addEventListener('click', () => {
            setPanelOpen(!panelOpen)
        })
    }
    if (!button || document.getElementById('addon-soundscape-panel')) {
        return
    }

    const panel = document.createElement('section')
    panel.id = 'addon-soundscape-panel'
    panel.hidden = true
    panel.setAttribute('aria-label', '声场混音')
    panel.innerHTML = renderPanel()
    document.body.appendChild(panel)

    panel.addEventListener('input', (event) => {
        const input = event.target
        if (!(input instanceof HTMLInputElement)) {
            return
        }
        if (input.id === 'addon-pomodoro-audio-toggle') {
            prefs.pomodoroAutoAudio = input.checked
            persistPrefs()
            return
        }
        if (input.dataset.track === undefined) {
            return
        }

        void onSliderInput(input)
    })

    panel.addEventListener('click', (event) => {
        const target = (event.target as HTMLElement | null)?.closest('button')
        if (!(target instanceof HTMLButtonElement)) {
            return
        }

        if (target.id === 'addon-soundscape-master') {
            void toggleMaster()
            return
        }

        const presetId = target.dataset.presetId
        if (presetId) {
            void applyPreset(presetId, false)
            return
        }

        const nextMode = target.dataset.rainMode
        if (nextMode === 'off' || nextMode === 'window' || nextMode === 'weather') {
            prefs.rainMode = nextMode
            persistPrefs()
            syncRainVisual()
            syncChrome()
            placePanel()
            return
        }

        const nextDensity = target.dataset.rainDensity
        if (nextDensity === 'light' || nextDensity === 'heavy') {
            prefs.rainDensity = nextDensity
            persistPrefs()
            syncRainVisual()
            syncChrome()
        }
    })

    document.addEventListener('addon-rain-status', () => {
        syncChrome()
        if (panelOpen) {
            placePanel()
        }
    })

    document.addEventListener('addon-weather-status', () => {
        syncChrome()
        if (panelOpen) {
            placePanel()
        }
    })

    const weatherIcon = document.querySelector('.weather-icon')
    if (weatherIcon) {
        const weatherObserver = new MutationObserver(() => {
            if (prefs.rainMode === 'weather') {
                syncRainVisual()
            }
        })
        weatherObserver.observe(weatherIcon, {
            attributes: true,
            attributeFilter: ['id'],
        })
    }

    document.addEventListener('pointerdown', (event) => {
        if (!panelOpen) {
            return
        }

        const target = event.target
        if (!(target instanceof Node)) {
            return
        }

        if (panel.contains(target) || button.contains(target)) {
            return
        }

        setPanelOpen(false)
    })

    // On window, so the topmost panel closes before the overlays and the settings drawer
    globalThis.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || event.isComposing || !panelOpen) {
            return
        }

        event.preventDefault()
        event.stopImmediatePropagation()
        setPanelOpen(false)
    }, true)

    document.addEventListener('addon-overlay-open', () => {
        setPanelOpen(false)
    })

    globalThis.addEventListener('resize', () => {
        if (panelOpen) {
            placePanel()
        }
    })

    globalThis.addEventListener('pagehide', () => {
        audioSeq++
        playing = false
        disposeAll()
        syncChrome()
    })
}

function renderPanel(): string {
    const rows = SOUND_LIST.map((sound) => {
        const pct = Math.round((prefs.tracks[sound.id] ?? 0) * 100)
        return `
            <label class="addon-soundscape-row">
                <span>${sound.label}</span>
                <input type="range" min="0" max="100" step="1" value="${pct}" data-track="${sound.id}" />
                <em>${pct}%</em>
            </label>
        `
    }).join('')

    const modes = RAIN_MODES.map((item) => {
        return `<button type="button" role="radio" data-rain-mode="${item.id}">${item.label}</button>`
    }).join('')

    const presets = SOUNDSCAPE_PRESETS.map((preset) => {
        return `<button type="button" class="addon-preset-pill" data-preset-id="${preset.id}">${preset.label}</button>`
    }).join('')

    return `
        <header>
            <strong>声场</strong>
            <div class="addon-soundscape-actions">
                <button type="button" id="addon-soundscape-master">播放</button>
            </div>
        </header>
        <div class="addon-soundscape-presets" role="group" aria-label="一键音景预设">
            ${presets}
        </div>
        <div class="addon-rain-block">
            <div class="addon-rain-mode" role="radiogroup" aria-label="雨景">
                <span class="addon-rain-capsule" aria-hidden="true"></span>
                ${modes}
            </div>
            <div class="addon-rain-density">
                <button type="button" data-rain-density="light">小雨</button>
                <button type="button" data-rain-density="heavy">大雨</button>
            </div>
            <p class="addon-rain-status"></p>
        </div>
        <div class="addon-soundscape-rows">${rows}</div>
        <label class="addon-soundscape-auto">
            <span>专注自动伴音</span>
            <input type="checkbox" class="switch" id="addon-pomodoro-audio-toggle" ${
        prefs.pomodoroAutoAudio ? 'checked' : ''
    } />
        </label>
    `
}

function setPanelOpen(open: boolean): void {
    panelOpen = open
    const panel = document.getElementById('addon-soundscape-panel')
    const button = document.getElementById('addon-soundscape-toggle')

    if (!panel || !button) {
        return
    }

    panel.hidden = !open
    button.classList.toggle('is-active', open)
    button.setAttribute('aria-expanded', open ? 'true' : 'false')

    if (open) {
        document.dispatchEvent(new Event('addon-soundscape-open'))
        syncChrome()
        placePanel()
    }
}

function placePanel(): void {
    const panel = document.getElementById('addon-soundscape-panel')
    const button = document.getElementById('addon-soundscape-toggle')
    if (!panel || !button) {
        return
    }

    const pad = 12
    const gap = 10
    const btn = button.getBoundingClientRect()
    const width = Math.min(panel.offsetWidth || 320, globalThis.innerWidth - pad * 2)
    const height = Math.min(panel.offsetHeight || 420, globalThis.innerHeight - pad * 2)
    const left = clamp(btn.right - width, pad, globalThis.innerWidth - width - pad)
    const spaceAbove = btn.top - pad
    const spaceBelow = globalThis.innerHeight - btn.bottom - pad
    const openUp = spaceAbove >= height || spaceAbove > spaceBelow
    const rawTop = openUp ? btn.top - height - gap : btn.bottom + gap
    const top = clamp(rawTop, pad, globalThis.innerHeight - height - pad)

    panel.style.width = `${width}px`
    panel.style.left = `${Math.round(left)}px`
    panel.style.top = `${Math.round(top)}px`
    panel.dataset.placement = openUp ? 'up' : 'down'
    placeRainCapsule()
}

async function onSliderInput(input: HTMLInputElement): Promise<void> {
    const id = input.dataset.track as SoundId | undefined
    if (!panelOpen || !id || !(id in prefs.tracks)) {
        return
    }

    autoStartedByPomodoro = false
    const pct = Math.max(0, Math.min(100, Number(input.value)))
    const volume = pct <= 0 ? 0 : Math.max(0.05, pct / 100)
    prefs.tracks[id] = volume
    persistPrefsSoon()
    updateRowLabel(input, pct)

    if (volume <= 0) {
        await setTrackVolume(id, 0)
        playing = isAudioPlaying()
        syncChrome()
        return
    }

    const seq = ++audioSeq
    await setTrackVolume(id, volume)
    if (seq !== audioSeq) {
        return
    }

    playing = isAudioPlaying()
    syncChrome()
}

function applyPresetToTracks(preset: SoundscapePreset): void {
    const next = emptyTracks()
    for (const sound of SOUND_LIST) {
        next[sound.id] = preset.tracks[sound.id] ?? 0
    }
    prefs.tracks = next
    prefs.lastPresetId = preset.id
}

async function applyPreset(presetId: string, fromPomodoro: boolean): Promise<void> {
    const preset = SOUNDSCAPE_PRESETS.find((item) => item.id === presetId)
    if (!preset) {
        return
    }
    autoStartedByPomodoro = fromPomodoro
    applyPresetToTracks(preset)
    persistPrefs()
    syncChrome()

    const seq = ++audioSeq
    const ok = await syncActiveTracks(prefs.tracks)
    if (seq !== audioSeq) {
        return
    }
    playing = ok
    syncChrome()
}

async function toggleMaster(): Promise<void> {
    autoStartedByPomodoro = false
    if (playing) {
        audioSeq++
        playing = false
        pauseAll()
        syncChrome()
        return
    }

    if (!hasConfiguredTracks()) {
        return
    }

    const seq = ++audioSeq
    const ok = await syncActiveTracks(prefs.tracks)
    if (seq !== audioSeq) {
        return
    }

    playing = ok
    syncChrome()
}

function syncRainVisual(): void {
    setWeatherWallpaperFollow(prefs.rainMode === 'weather')
    applyRainScene()
}

function applyRainScene(): void {
    setRainScene(prefs.rainMode, prefs.rainMode === 'weather' ? weatherRainDensity() : prefs.rainDensity)
}

function syncChrome(): void {
    const button = document.getElementById('addon-soundscape-toggle')
    const master = document.getElementById('addon-soundscape-master')
    const mode = prefs.rainMode

    button?.classList.toggle('is-playing', playing)
    if (master instanceof HTMLButtonElement) {
        master.textContent = playing ? '静音' : '播放'
        master.disabled = !playing && !hasConfiguredTracks()
    }

    for (const item of RAIN_MODES) {
        const control = document.querySelector<HTMLButtonElement>(
            `#addon-soundscape-panel [data-rain-mode="${item.id}"]`,
        )
        if (!control) {
            continue
        }

        const selected = mode === item.id
        control.classList.toggle('is-on', selected)
        control.setAttribute('aria-checked', selected ? 'true' : 'false')
    }

    const densityRow = document.querySelector<HTMLElement>('#addon-soundscape-panel .addon-rain-density')
    if (densityRow) {
        densityRow.hidden = mode !== 'window'
    }

    for (const density of ['light', 'heavy'] as RainDensity[]) {
        const control = document.querySelector<HTMLButtonElement>(
            `#addon-soundscape-panel [data-rain-density="${density}"]`,
        )
        if (!control) {
            continue
        }

        control.classList.toggle('is-on', prefs.rainDensity === density)
    }

    const status = document.querySelector<HTMLElement>('#addon-soundscape-panel .addon-rain-status')
    if (status) {
        status.textContent = [getWeatherWallpaperStatus(), getRainStatus()].filter(Boolean).join(' · ')
        status.hidden = status.textContent.length === 0
    }

    placeRainCapsule()

    for (const preset of SOUNDSCAPE_PRESETS) {
        const pill = document.querySelector<HTMLButtonElement>(
            `#addon-soundscape-panel [data-preset-id="${preset.id}"]`,
        )
        if (!pill) {
            continue
        }
        const matches = SOUND_LIST.every((sound) => {
            const expected = preset.tracks[sound.id] ?? 0
            return Math.abs((prefs.tracks[sound.id] ?? 0) - expected) < 0.02
        })
        pill.classList.toggle('is-on', matches)
    }

    const autoToggle = document.getElementById('addon-pomodoro-audio-toggle') as HTMLInputElement | null
    if (autoToggle) {
        autoToggle.checked = prefs.pomodoroAutoAudio
    }

    for (const sound of SOUND_LIST) {
        const input = document.querySelector<HTMLInputElement>(
            `#addon-soundscape-panel input[data-track="${sound.id}"]`,
        )
        if (!input) {
            continue
        }

        const pct = Math.round((prefs.tracks[sound.id] ?? 0) * 100)
        input.value = String(pct)
        updateRowLabel(input, pct)
    }
}

function placeRainCapsule(): void {
    const group = document.querySelector<HTMLElement>('#addon-soundscape-panel .addon-rain-mode')
    const capsule = group?.querySelector<HTMLElement>('.addon-rain-capsule')
    const selected = group?.querySelector<HTMLElement>('[data-rain-mode].is-on')
    if (!group || !capsule || !selected) {
        return
    }

    capsule.style.width = `${selected.offsetWidth}px`
    capsule.style.height = `${selected.offsetHeight}px`
    capsule.style.transform = `translate(${selected.offsetLeft}px, ${selected.offsetTop}px)`
    capsule.classList.add('is-ready')
}

function updateRowLabel(input: HTMLInputElement, pct: number): void {
    const label = input.parentElement?.querySelector('em')
    if (label) {
        label.textContent = `${pct}%`
    }
}

function hasConfiguredTracks(): boolean {
    return SOUND_LIST.some((sound) => (prefs.tracks[sound.id] ?? 0) > 0)
}

function readPrefs(): SoundscapePrefs {
    const fallback: SoundscapePrefs = {
        rainMode: 'off',
        rainDensity: 'light',
        tracks: emptyTracks(),
        pomodoroAutoAudio: DEFAULT_POMODORO_AUTO_AUDIO,
        lastPresetId: SOUNDSCAPE_PRESETS[0].id,
    }

    try {
        const raw = localStorage.getItem(STORAGE_KEY)
        if (!raw) {
            return fallback
        }

        const parsed = JSON.parse(raw) as Partial<SoundscapePrefs> & { rain?: boolean }
        const tracks = emptyTracks()

        for (const sound of SOUND_LIST) {
            const value = parsed.tracks?.[sound.id]
            tracks[sound.id] = typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0
        }

        const rainMode = parsed.rainMode === 'window' || parsed.rainMode === 'weather'
            ? parsed.rainMode
            : parsed.rain === true
            ? 'window'
            : 'off'

        const validPreset = SOUNDSCAPE_PRESETS.some((item) => item.id === parsed.lastPresetId)
            ? (parsed.lastPresetId as string)
            : SOUNDSCAPE_PRESETS[0].id

        return {
            rainMode,
            rainDensity: parsed.rainDensity === 'heavy' ? 'heavy' : 'light',
            tracks,
            pomodoroAutoAudio: parsed.pomodoroAutoAudio === true,
            lastPresetId: validPreset,
        }
    } catch {
        return fallback
    }
}

function emptyTracks(): Record<SoundId, number> {
    return {
        river: 0,
        waves: 0,
        campfire: 0,
        droplets: 0,
        jungle: 0,
        'light-rain': 0,
        'rain-on-leaves': 0,
    }
}

function persistPrefsSoon(): void {
    globalThis.clearTimeout(persistTimer)
    persistTimer = globalThis.setTimeout(() => {
        persistPrefs()
    }, 180)
}

function persistPrefs(): void {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs))
    } catch {
        // Storage can be unavailable in restricted contexts.
    }
}

function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value))
}
