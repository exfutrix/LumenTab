import {
    disposeAll,
    isAudioPlaying,
    pauseAll,
    setTrackVolume,
    type SoundId,
    syncActiveTracks,
} from './ambient-audio.ts'
import { getRainStatus, mountRainScene, type RainDensity, type RainMode, setRainScene } from './rain-window.ts'
import { readAddonConfig, setSoundscapePrefs, type SoundscapePrefs } from './addon-store.ts'
import { showAddonToast } from './addon-toast.ts'
import { addonText } from './addon-i18n.ts'
import {
    createEmptyTracks,
    DEFAULT_POMODORO_AUTO_AUDIO,
    SOUNDSCAPE_PRESETS,
    type SoundscapePreset,
} from './soundscape-presets.ts'

export { DEFAULT_POMODORO_AUTO_AUDIO, SOUNDSCAPE_PRESETS, type SoundscapePreset }

export function sliderPercentToVolume(pct: number): number {
    if (!Number.isFinite(pct) || pct <= 0) {
        return 0
    }
    return Math.min(1, pct / 100)
}

const SOUND_LIST: Array<{ id: SoundId; label: string; labelEn: string }> = [
    { id: 'river', label: '河流', labelEn: 'River' },
    { id: 'waves', label: '波浪', labelEn: 'Waves' },
    { id: 'campfire', label: '篝火', labelEn: 'Campfire' },
    { id: 'droplets', label: '水滴', labelEn: 'Droplets' },
    { id: 'jungle', label: '丛林', labelEn: 'Jungle' },
    { id: 'light-rain', label: '小雨', labelEn: 'Light rain' },
    { id: 'rain-on-leaves', label: '雨打树叶', labelEn: 'Leaf rain' },
]
const RAIN_MODES: Array<{ id: RainMode; label: string; labelEn: string }> = [
    { id: 'off', label: '关', labelEn: 'Off' },
    { id: 'window', label: '雨窗', labelEn: 'Rain window' },
]

const prefs = readPrefs()
let initialized = false
let panelOpen = false
let playing = false
let audioStarting = false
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
        if (playing || audioStarting) {
            audioSeq++
            playing = false
            audioStarting = false
            autoStartedByPomodoro = false
            pauseAll()
            syncChrome()
        }
        return
    }
    if (type === 'toggle-mute') {
        if (playing || audioStarting) {
            audioSeq++
            playing = false
            audioStarting = false
            autoStartedByPomodoro = false
            pauseAll()
            syncChrome()
            showAddonToast(addonText('环境音已静音', 'Soundscape muted'))
            return
        }
        if (!hasConfiguredTracks()) {
            const preset = SOUNDSCAPE_PRESETS.find((item) => item.id === prefs.lastPresetId) ?? SOUNDSCAPE_PRESETS[0]
            applyPresetToTracks(preset)
            persistPrefs()
        }
        const seq = ++audioSeq
        audioStarting = true
        void syncActiveTracks(prefs.tracks).then((ok) => {
            if (seq !== audioSeq) {
                return
            }
            audioStarting = false
            playing = ok
            syncChrome()
            showAddonToast(
                ok
                    ? addonText('已恢复环境音', 'Soundscape resumed')
                    : addonText('暂无可播放的环境音', 'No audio tracks available'),
            )
        })
        return
    }
    if (type === 'preset' && value) {
        void applyPreset(value, false)
        return
    }
    if (type === 'rain' && value === 'toggle') {
        prefs.rainMode = prefs.rainMode === 'window' ? 'off' : 'window'
        persistPrefs()
        syncRainVisual()
        syncChrome()
        if (panelOpen) {
            placePanel()
        }
        showAddonToast(
            prefs.rainMode === 'window'
                ? addonText('已开启雨窗', 'Rain window on')
                : addonText('已关闭雨窗', 'Rain window off'),
        )
        return
    }
    if (type === 'rain' && (value === 'off' || value === 'window')) {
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
        if (!prefs.pomodoroAutoAudio || playing || audioStarting) {
            return
        }
        if (!hasConfiguredTracks()) {
            const preset = SOUNDSCAPE_PRESETS.find((item) => item.id === prefs.lastPresetId) ?? SOUNDSCAPE_PRESETS[0]
            applyPresetToTracks(preset)
            persistPrefs()
        }
        const seq = ++audioSeq
        audioStarting = true
        void syncActiveTracks(prefs.tracks).then((ok) => {
            if (seq !== audioSeq) {
                return
            }
            audioStarting = false
            playing = ok
            autoStartedByPomodoro = ok
            syncChrome()
        })
        return
    }

    if (autoStartedByPomodoro && (playing || audioStarting)) {
        autoStartedByPomodoro = false
        audioSeq++
        playing = false
        audioStarting = false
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
        button.title = addonText('声场面板', 'Soundscape mixer')
        button.setAttribute('aria-label', addonText('声场', 'Soundscape'))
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
        if (nextMode === 'off' || nextMode === 'window') {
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
        if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229 || !panelOpen) {
            return
        }

        event.preventDefault()
        event.stopImmediatePropagation()
        setPanelOpen(false)
    }, true)

    document.addEventListener('addon-overlay-open', () => {
        setPanelOpen(false)
    })

    document.addEventListener('addon-settings-open', () => {
        setPanelOpen(false)
    })

    document.addEventListener('addon-lang-changed', () => {
        panel.setAttribute('aria-label', addonText('声场混音', 'Soundscape mixer'))
        panel.innerHTML = renderPanel()
        syncChrome()
        if (panelOpen) {
            placePanel()
        }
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
            <label class="addon-soundscape-row${pct > 0 ? ' is-active' : ''}">
                <span>${addonText(sound.label, sound.labelEn)}</span>
                <input type="range" min="0" max="100" step="1" value="${pct}" data-track="${sound.id}" style="--pct:${pct}%" />
                <em>${pct}%</em>
            </label>
        `
    }).join('')

    const modes = RAIN_MODES.map((item) => {
        return `<button type="button" role="radio" data-rain-mode="${item.id}">${
            addonText(item.label, item.labelEn)
        }</button>`
    }).join('')

    const presets = SOUNDSCAPE_PRESETS.map((preset) => {
        return `<button type="button" class="addon-preset-pill" data-preset-id="${preset.id}">${
            addonText(preset.label, preset.labelEn)
        }</button>`
    }).join('')

    return `
        <header>
            <strong>${addonText('声场', 'Soundscape')}</strong>
            <div class="addon-soundscape-actions">
                <button type="button" id="addon-soundscape-master">${addonText('播放', 'Play')}</button>
            </div>
        </header>
        <div class="addon-soundscape-presets" role="group" aria-label="${addonText('一键音景预设', 'Presets')}">
            ${presets}
        </div>
        <div class="addon-rain-block">
            <div class="addon-rain-mode" role="radiogroup" aria-label="${addonText('雨景', 'Rain window')}">
                <span class="addon-rain-capsule" aria-hidden="true"></span>
                ${modes}
            </div>
            <div class="addon-rain-density" role="radiogroup" aria-label="${addonText('雨量', 'Rain density')}">
                <span class="addon-rain-capsule" aria-hidden="true"></span>
                <button type="button" role="radio" data-rain-density="light">${addonText('小雨', 'Light')}</button>
                <button type="button" role="radio" data-rain-density="heavy">${addonText('大雨', 'Heavy')}</button>
            </div>
            <p class="addon-rain-status"></p>
        </div>
        <div class="addon-soundscape-rows">${rows}</div>
        <label class="addon-soundscape-auto">
            <span>${addonText('专注自动伴音', 'Auto-play in Focus')}</span>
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
    // Read layout geometry so :active scale(0.92) on the dock button never shifts the anchor
    const dock = button.offsetParent instanceof HTMLElement ? button.offsetParent : null
    const btnLeft = (dock ? dock.offsetLeft : 0) + button.offsetLeft
    const btnTop = (dock ? dock.offsetTop : 0) + button.offsetTop
    const btnRight = btnLeft + button.offsetWidth
    const btnBottom = btnTop + button.offsetHeight

    const width = panel.offsetWidth || 344
    const left = clamp(btnRight - width, pad, globalThis.innerWidth - width - pad)
    const spaceAbove = btnTop - pad
    const spaceBelow = globalThis.innerHeight - btnBottom - pad
    const openUp = spaceAbove > spaceBelow
    let top: number

    if (openUp) {
        panel.style.maxHeight = `${Math.max(200, spaceAbove - gap)}px`
        const height = panel.offsetHeight
        top = Math.max(pad, btnTop - height - gap)
    } else {
        top = btnBottom + gap
        panel.style.maxHeight = `${Math.max(200, globalThis.innerHeight - top - pad)}px`
    }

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
    const volume = sliderPercentToVolume(pct)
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
    const ok = await setTrackVolume(id, volume)
    if (seq !== audioSeq) {
        return
    }

    playing = isAudioPlaying()
    if (!ok && !playing) {
        showAddonToast(addonText('环境音加载或播放失败，请重试', 'Failed to play ambient audio — please try again'))
    }
    syncChrome()
}

function applyPresetToTracks(preset: SoundscapePreset): void {
    const next = createEmptyTracks()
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
    if (!ok) {
        showAddonToast(addonText('环境音加载或播放失败，请重试', 'Failed to play ambient audio — please try again'))
    }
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
    if (!ok) {
        showAddonToast(addonText('环境音加载或播放失败，请重试', 'Failed to play ambient audio — please try again'))
    }
    syncChrome()
}

function syncRainVisual(): void {
    applyRainScene()
}

function applyRainScene(): void {
    setRainScene(prefs.rainMode, prefs.rainDensity)
}

function syncChrome(): void {
    const button = document.getElementById('addon-soundscape-toggle')
    const master = document.getElementById('addon-soundscape-master')
    const mode = prefs.rainMode

    button?.classList.toggle('is-playing', playing)
    if (master instanceof HTMLButtonElement) {
        master.textContent = playing ? addonText('暂停', 'Pause') : addonText('播放', 'Play')
        master.setAttribute('aria-pressed', playing ? 'true' : 'false')
        master.classList.toggle('is-playing', playing)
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

        const selected = prefs.rainDensity === density
        control.classList.toggle('is-on', selected)
        control.setAttribute('aria-checked', selected ? 'true' : 'false')
    }

    const status = document.querySelector<HTMLElement>('#addon-soundscape-panel .addon-rain-status')
    if (status) {
        status.textContent = getRainStatus()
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
    const groups: Array<[string, string]> = [
        ['.addon-rain-mode', '[data-rain-mode].is-on'],
        ['.addon-rain-density', '[data-rain-density].is-on'],
    ]

    for (const [groupSelector, selectedSelector] of groups) {
        const group = document.querySelector<HTMLElement>(`#addon-soundscape-panel ${groupSelector}`)
        const capsule = group?.querySelector<HTMLElement>('.addon-rain-capsule')
        const selected = group?.querySelector<HTMLElement>(selectedSelector)
        if (!group || group.hidden || !capsule || !selected || selected.offsetWidth === 0) {
            continue
        }

        const isInitial = !capsule.classList.contains('is-ready')
        capsule.style.width = `${selected.offsetWidth}px`
        capsule.style.height = `${selected.offsetHeight}px`
        capsule.style.transform = `translate3d(${selected.offsetLeft}px, ${selected.offsetTop}px, 0)`
        if (isInitial) {
            void capsule.offsetWidth
            capsule.classList.add('is-ready')
        }
    }
}

function updateRowLabel(input: HTMLInputElement, pct: number): void {
    input.style.setProperty('--pct', `${pct}%`)
    input.parentElement?.classList.toggle('is-active', pct > 0)
    const label = input.parentElement?.querySelector('em')
    if (label) {
        label.textContent = `${pct}%`
    }
}

function hasConfiguredTracks(): boolean {
    return SOUND_LIST.some((sound) => (prefs.tracks[sound.id] ?? 0) > 0)
}

function readPrefs(): SoundscapePrefs {
    return readAddonConfig().soundscape
}

function persistPrefsSoon(): void {
    globalThis.clearTimeout(persistTimer)
    persistTimer = globalThis.setTimeout(() => {
        persistPrefs()
    }, 180)
}

function persistPrefs(): void {
    setSoundscapePrefs(prefs)
}

function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value))
}
