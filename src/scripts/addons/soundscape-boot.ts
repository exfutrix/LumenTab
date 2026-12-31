import { readAddonConfig } from './addon-store.ts'
import { addonText } from './addon-i18n.ts'

type SoundscapeModule = typeof import('./soundscape.ts')

let loadedModule: SoundscapeModule | null = null
let loadPromise: Promise<SoundscapeModule> | null = null

interface SavedBootPrefs {
    rainMode: 'off' | 'window'
    pomodoroAutoAudio: boolean
}

function readBootPrefs(): SavedBootPrefs {
    const soundscape = readAddonConfig().soundscape
    return {
        rainMode: soundscape.rainMode,
        pomodoroAutoAudio: soundscape.pomodoroAutoAudio,
    }
}

export function loadSoundscape(): Promise<SoundscapeModule> {
    if (loadedModule) {
        return Promise.resolve(loadedModule)
    }
    if (!loadPromise) {
        loadPromise = import('./soundscape.ts').then((mod) => {
            loadedModule = mod
            mod.initSoundscape()
            return mod
        })
    }
    return loadPromise
}

function mountSoundscapeButton(): void {
    const dock = document.getElementById('addon-widget-dock')
    if (!dock || document.getElementById('addon-soundscape-toggle')) {
        return
    }

    const button = document.createElement('button')
    button.type = 'button'
    button.id = 'addon-soundscape-toggle'
    button.className = 'is-available'
    button.title = addonText('声场面板', 'Soundscape mixer')
    button.setAttribute('aria-label', addonText('声场', 'Soundscape'))
    button.setAttribute('aria-expanded', 'false')
    button.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 9.2v5.6h3.1L12 18.4V5.6L7.6 9.2H4.5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M15.2 9.1a3.4 3.4 0 0 1 0 5.8M17.6 7a6.2 6.2 0 0 1 0 10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>'
    dock.appendChild(button)

    document.addEventListener('addon-lang-changed', () => {
        button.title = addonText('声场面板', 'Soundscape mixer')
        button.setAttribute('aria-label', addonText('声场', 'Soundscape'))
    })

    button.addEventListener('click', () => {
        void loadSoundscape().then((mod) => mod.toggleSoundscapePanel())
    })
}

const initial = readBootPrefs()
if (initial.rainMode === 'window') {
    globalThis.setTimeout(() => {
        void loadSoundscape()
    }, 0)
}

queueMicrotask(() => {
    mountSoundscapeButton()
    if (!document.getElementById('addon-soundscape-toggle')) {
        globalThis.setTimeout(mountSoundscapeButton, 20)
    }
})

document.addEventListener('addon-soundscape-command', (event: Event) => {
    const detail = (event as CustomEvent<{ type?: string; value?: string }>).detail
    if (!detail?.type) {
        return
    }
    if (detail.type === 'mute' && !loadedModule) {
        return
    }
    void loadSoundscape().then((mod) => mod.runSoundscapeCommand(detail.type ?? '', detail.value))
})

document.addEventListener('addon-pomodoro-audio', (event: Event) => {
    const action = (event as CustomEvent<{ action?: 'start' | 'stop' }>).detail?.action
    if (action === 'start') {
        if (!readBootPrefs().pomodoroAutoAudio) {
            return
        }
        if (loadedModule) {
            loadedModule.handlePomodoroAudio('start')
            return
        }
        void loadSoundscape().then((mod) => mod.handlePomodoroAudio('start'))
        return
    }
    if (action === 'stop' && loadedModule) {
        loadedModule.handlePomodoroAudio('stop')
    }
})
