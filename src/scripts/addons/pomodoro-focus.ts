const IDLE_MS = 2500

const pomodoroContainer = document.getElementById('pomodoro_container')
const modeHost = document.getElementById('pmdr_modes')

let capsule: HTMLSpanElement | null = null
let idleTimer: ReturnType<typeof setTimeout> | undefined
let watching = false
let wasShown = false
let wasRunning = false

queueMicrotask(() => {
    mountCapsule()
    bindModeCapsule()
    bindPomodoroAudioLink()
    watchPomodoroChrome()
    syncPomodoroChrome()
})

function bindPomodoroAudioLink(): void {
    document.getElementById('pmdr_start')?.addEventListener('click', () => {
        // Trigger inside direct user gesture so Web Audio can unlock cleanly
        document.dispatchEvent(new CustomEvent('addon-pomodoro-audio', { detail: { action: 'start' } }))
    })
}

function mountCapsule(): void {
    if (!modeHost || modeHost.querySelector('.addon-pmdr-capsule')) {
        capsule = modeHost?.querySelector('.addon-pmdr-capsule') ?? null
        return
    }

    capsule = document.createElement('span')
    capsule.className = 'addon-pmdr-capsule'
    capsule.setAttribute('aria-hidden', 'true')
    modeHost.prepend(capsule)
}

function bindModeCapsule(): void {
    modeHost?.addEventListener('pointerdown', (event) => {
        const mode = (event.target as HTMLElement | null)?.closest('.pomodoro_mode')

        if (mode instanceof HTMLElement) {
            moveCapsule(mode, true)
        }
    })

    modeHost?.addEventListener('change', () => {
        moveCapsule(selectedMode(), true)
    })

    globalThis.addEventListener('resize', () => {
        moveCapsule(selectedMode(), false)
    })

    document.fonts.addEventListener('loadingdone', () => {
        moveCapsule(selectedMode(), false)
    })
}

function watchPomodoroChrome(): void {
    const observer = new MutationObserver(() => {
        syncPomodoroChrome()
    })

    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] })

    if (pomodoroContainer) {
        observer.observe(pomodoroContainer, { attributes: true, attributeFilter: ['class'] })
    }
}

function syncPomodoroChrome(): void {
    const open = document.body.classList.contains('addon-pomodoro-open')
    const shown = document.body.classList.contains('addon-pomodoro-shown')
    const running = isTimerRunning()

    if (!shown) {
        if (wasRunning || wasShown) {
            document.dispatchEvent(new CustomEvent('addon-pomodoro-audio', { detail: { action: 'stop' } }))
        }
        wasShown = false
        wasRunning = false
        stopIdleWatch()
        setIdle(false)
        return
    }

    if (wasRunning && !running) {
        document.dispatchEvent(new CustomEvent('addon-pomodoro-audio', { detail: { action: 'stop' } }))
    }
    wasRunning = running

    // Place synchronously on open so the capsule is ready on frame 1
    const animate = wasShown
    wasShown = true
    if (animate) {
        requestAnimationFrame(() => {
            moveCapsule(selectedMode(), true)
        })
    } else {
        moveCapsule(selectedMode(), false)
    }

    if (open && running) {
        startIdleWatch()
        return
    }

    stopIdleWatch()

    if (open) {
        setIdle(false)
    }
}

function startIdleWatch(): void {
    if (!watching) {
        watching = true
        document.addEventListener('pointermove', onFocusActivity)
        document.addEventListener('pointerdown', onFocusActivity)
        document.addEventListener('keydown', onFocusKeydown)
    }

    scheduleIdle()
}

function stopIdleWatch(): void {
    if (watching) {
        watching = false
        document.removeEventListener('pointermove', onFocusActivity)
        document.removeEventListener('pointerdown', onFocusActivity)
        document.removeEventListener('keydown', onFocusKeydown)
    }

    globalThis.clearTimeout(idleTimer)
}

function onFocusActivity(): void {
    setIdle(false)
    scheduleIdle()
}

function onFocusKeydown(event: KeyboardEvent): void {
    if (event.isComposing || event.keyCode === 229) {
        return
    }
    onFocusActivity()
}

function scheduleIdle(): void {
    globalThis.clearTimeout(idleTimer)

    if (!document.body.classList.contains('addon-pomodoro-open') || !isTimerRunning()) {
        return
    }

    idleTimer = globalThis.setTimeout(() => {
        if (document.body.classList.contains('addon-pomodoro-open') && isTimerRunning()) {
            setIdle(true)
        }
    }, IDLE_MS)
}

function setIdle(idle: boolean): void {
    document.body.classList.toggle('addon-pomodoro-idle', idle)
}

function isTimerRunning(): boolean {
    return !!pomodoroContainer?.classList.contains('started')
}

function selectedMode(): HTMLElement | null {
    return modeHost?.querySelector<HTMLElement>('.pomodoro_mode:has(input:checked)') ?? null
}

function moveCapsule(mode: HTMLElement | null, animate: boolean): void {
    if (!(modeHost && capsule && mode)) {
        capsule?.classList.remove('is-ready')
        return
    }

    // Offsets ignore the scale of the opening transition
    if (!animate) {
        capsule.classList.remove('is-animated')
        capsule.style.width = `${mode.offsetWidth}px`
        capsule.style.height = `${mode.offsetHeight}px`
        capsule.style.transform = `translate3d(${mode.offsetLeft}px, ${mode.offsetTop}px, 0)`
        void capsule.offsetWidth
        capsule.classList.add('is-ready')
        return
    }
    capsule.classList.add('is-animated')
    capsule.style.width = `${mode.offsetWidth}px`
    capsule.style.height = `${mode.offsetHeight}px`
    capsule.style.transform = `translate3d(${mode.offsetLeft}px, ${mode.offsetTop}px, 0)`
    capsule.classList.add('is-ready')
}
