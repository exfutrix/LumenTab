import { isTypingTarget } from '../features/links/helpers.ts'
import { pausePomodoroIfRunning, pomodoro, startPomodoroFocus } from '../features/pomodoro.ts'
import { enableAndShowNotes } from '../features/notes.ts'
import { markSpotlightOnboarded, readAddonConfig, recordLinkFrecency } from './addon-store.ts'
import { addonText } from './addon-i18n.ts'

export type LauncherKeyResult =
    | { action: 'open'; seed: string }
    | { action: 'toggle' }
    | null

export interface LauncherKeyInput {
    key: string
    code: string
    ctrlKey: boolean
    metaKey: boolean
    altKey: boolean
    shiftKey: boolean
    repeat: boolean
    isComposing: boolean
    keyCode: number
    typing: boolean
    typingSpotlight: boolean
    settingsOpen: boolean
    contextMenuOpen: boolean
    soundscapeOpen: boolean
    searchOpen: boolean
    pomodoroOpen: boolean
    notesOpen: boolean
}

export function resolveLauncherKey(input: LauncherKeyInput): LauncherKeyResult {
    if (input.isComposing || input.keyCode === 229 || input.repeat) {
        return null
    }

    const isCtrlOrMetaK = input.code === 'KeyK' && (input.ctrlKey || input.metaKey) && !input.altKey && !input.shiftKey
    if (isCtrlOrMetaK) {
        if (input.pomodoroOpen || (input.typing && !input.typingSpotlight)) {
            return null
        }
        return { action: 'toggle' }
    }

    if (input.ctrlKey || input.metaKey || input.altKey) {
        return null
    }
    if (
        input.typing ||
        input.settingsOpen ||
        input.contextMenuOpen ||
        input.searchOpen ||
        input.pomodoroOpen ||
        input.notesOpen
    ) {
        return null
    }

    if (input.key === '/' || (input.key === 'Tab' && !input.shiftKey)) {
        return { action: 'open', seed: '' }
    }
    if (input.key.length === 1 && input.key !== ' ') {
        return { action: 'open', seed: input.key }
    }

    return null
}

const OVERLAY_WIDGETS = new Set(['notes', 'quotes', 'pomodoro', 'searchbar'])

const notesContainer = document.getElementById('notes_container')
const quotesContainer = document.getElementById('quotes_container')
const pomodoroContainer = document.getElementById('pomodoro_container')
const searchContainer = document.getElementById('sb_container')

const POMODORO_FADE_MS = 220

type SpotlightModule = typeof import('./spotlight.ts')

let notesOpen = false
let pomodoroOpen = false
let searchOpen = false
let pendingSeed = ''
let spotlightMod: SpotlightModule | null = null
let spotlightLoad: Promise<SpotlightModule> | null = null
let pomodoroFadeTimer: ReturnType<typeof setTimeout> | undefined
let firstRunHintEl: HTMLButtonElement | null = null
let hasAnyLinkCached = true

export function shouldFocusCleanPage(search: string): boolean {
    try {
        return new URLSearchParams(search).get('ready') === '1'
    } catch {
        return false
    }
}

function focusPageSilently(): void {
    document.body.tabIndex = -1
    if (!document.activeElement || document.activeElement === document.documentElement) {
        document.body.focus({ preventScroll: true })
    }
}

queueMicrotask(() => {
    mountDock()
    bindWidgetControls()
    watchWidgetState()
    syncWidgetChrome()
    syncSettingsInert()
    stripOverlayWidgetsFromGrid()
    scheduleSpotlightPrefetch()
    if (shouldFocusCleanPage(globalThis.location?.search ?? '')) {
        try {
            const cleanUrl = `${globalThis.location.pathname}${globalThis.location.hash}`
            globalThis.history.replaceState(null, '', cleanUrl)
        } catch {
            // Ignore history restrictions
        }
        focusPageSilently()
        requestAnimationFrame(focusPageSilently)
        globalThis.setTimeout(focusPageSilently, 60)
    }
})

function syncSettingsInert(): void {
    const settings = document.getElementById('settings') as (HTMLElement & { inert?: boolean }) | null
    if (!settings) {
        return
    }
    settings.inert = !settings.classList.contains('shown')
}

function scheduleSpotlightPrefetch(): void {
    if (spotlightMod || spotlightLoad) {
        return
    }
    const ric = (globalThis as typeof globalThis & {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
    }).requestIdleCallback
    if (typeof ric === 'function') {
        ric(() => {
            void loadSpotlight()
        }, { timeout: 1500 })
        return
    }
    if (!('Deno' in globalThis)) {
        globalThis.setTimeout(() => {
            void loadSpotlight()
        }, 800)
    }
}

function mountDock(): void {
    if (document.getElementById('addon-widget-dock')) {
        return
    }

    const dock = document.createElement('div')
    dock.id = 'addon-widget-dock'
    dock.innerHTML = `
        <button type="button" id="addon-search-toggle" class="is-available" title="Spotlight (直接打字或按 /)" aria-label="Spotlight">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.6" cy="10.6" r="5.4" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M14.8 14.8 19.2 19.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
        </button>
        <button type="button" id="addon-pomodoro-toggle" title="番茄钟专注" aria-label="Pomodoro">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="7.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 13V9.4M9.2 3.8h5.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
        </button>
        <button type="button" id="addon-notes-toggle" title="悬浮笔记" aria-label="Notes">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.8h7.2L17.8 8.4V19.2H7z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M14.1 4.9v3.6h3.5M9.2 12h5.6M9.2 15.2h4.2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>
        </button>
    `
    document.body.appendChild(dock)

    if (!document.getElementById('addon-search-backdrop')) {
        const backdrop = document.createElement('div')
        backdrop.id = 'addon-search-backdrop'
        document.body.appendChild(backdrop)
    }

    if (!document.getElementById('addon-first-run-hint')) {
        const hint = document.createElement('button')
        hint.type = 'button'
        hint.id = 'addon-first-run-hint'
        hint.hidden = true
        hint.addEventListener('click', () => {
            markSpotlightOnboarded()
            syncFirstRunHint()
            setSearchOpen(true)
        })
        document.body.appendChild(hint)
        firstRunHintEl = hint
        syncFirstRunHint()
    }
}

function syncFirstRunHint(): void {
    const el = firstRunHintEl ?? document.getElementById('addon-first-run-hint') as HTMLButtonElement | null
    if (!el) {
        return
    }
    el.textContent = addonText(
        '直接打字搜索，或点右上角开始',
        'Type anywhere to search · or use top-right buttons',
    )
    const onboarded = readAddonConfig().spotlight.onboarded === true
    const anyLink = hasAnyLinkCached || Boolean(document.querySelector('#linkblocks .link, #linkblocks .block'))
    el.hidden = onboarded || anyLink
}

function syncDockLabels(): void {
    const searchBtn = document.getElementById('addon-search-toggle')
    if (searchBtn) {
        searchBtn.title = addonText('Spotlight (直接打字或按 /)', 'Spotlight (type anywhere or /)')
        searchBtn.setAttribute('aria-label', 'Spotlight')
    }
    const pmdrBtn = document.getElementById('addon-pomodoro-toggle')
    if (pmdrBtn) {
        pmdrBtn.title = addonText('番茄钟专注', 'Pomodoro focus')
        pmdrBtn.setAttribute('aria-label', addonText('番茄钟', 'Pomodoro'))
    }
    const notesBtn = document.getElementById('addon-notes-toggle')
    if (notesBtn) {
        notesBtn.title = addonText('悬浮笔记', 'Floating notes')
        notesBtn.setAttribute('aria-label', addonText('笔记', 'Notes'))
    }
    syncFirstRunHint()
}

function bindWidgetControls(): void {
    syncDockLabels()
    document.addEventListener('addon-lang-changed', () => {
        syncDockLabels()
    })
    document.addEventListener('addon-config-changed', () => {
        syncFirstRunHint()
    })
    document.addEventListener('addon-links-added', () => {
        hasAnyLinkCached = true
        markSpotlightOnboarded()
        syncFirstRunHint()
    })
    hasAnyLinkCached = Boolean(document.querySelector('#linkblocks .link, #linkblocks .block'))
    globalThis.setTimeout(() => {
        hasAnyLinkCached = Boolean(document.querySelector('#linkblocks .link, #linkblocks .block'))
        syncFirstRunHint()
    }, 300)

    document.getElementById('addon-notes-toggle')?.addEventListener('click', () => {
        setNotesOpen(!notesOpen)
    })

    document.getElementById('addon-pomodoro-toggle')?.addEventListener('click', () => {
        setPomodoroOpen(!pomodoroOpen)
    })

    document.getElementById('addon-search-toggle')?.addEventListener('click', () => {
        setSearchOpen(!searchOpen)
    })

    const searchBackdrop = document.getElementById('addon-search-backdrop')
    let searchBackdropDown = false
    searchBackdrop?.addEventListener('pointerdown', (event) => {
        searchBackdropDown = event.target === searchBackdrop && event.button === 0
    })
    searchBackdrop?.addEventListener('pointercancel', () => {
        searchBackdropDown = false
    })
    searchBackdrop?.addEventListener('click', (event) => {
        const wasDown = searchBackdropDown
        searchBackdropDown = false
        if ((!wasDown && event.detail > 0) || event.target !== searchBackdrop) {
            return
        }
        event.preventDefault()
        event.stopPropagation()
        const gearRect = document.getElementById('show-settings')?.getBoundingClientRect()
        const hitGear = Boolean(
            gearRect &&
                gearRect.width > 0 &&
                gearRect.height > 0 &&
                event.clientX >= gearRect.left &&
                event.clientX <= gearRect.right &&
                event.clientY >= gearRect.top &&
                event.clientY <= gearRect.bottom,
        )
        setSearchOpen(false)
        if (hitGear && !document.getElementById('settings')?.classList.contains('shown')) {
            document.dispatchEvent(new CustomEvent('toggle-settings'))
        }
    })

    document.addEventListener('pointerdown', (event) => {
        const inside = event.composedPath().some((node) => {
            return node instanceof Element &&
                node.matches('#notes_container, #addon-widget-dock, #settings, #show-settings, #contextmenu')
        })

        if (notesOpen && !inside) {
            setNotesOpen(false)
        }
    })

    // The mixer sits above these, so only one of them stays open
    document.addEventListener('addon-soundscape-open', () => {
        setNotesOpen(false)
        setSearchOpen(false)
    })

    document.addEventListener('addon-overlay-open', (event: Event) => {
        const source = (event as CustomEvent<{ source?: string }>).detail?.source
        if (source === 'quick-add') {
            setNotesOpen(false)
            setSearchOpen(false)
        }
    })

    document.addEventListener('addon-settings-open', () => {
        setNotesOpen(false)
        setSearchOpen(false)
        if (pomodoroOpen) {
            pausePomodoroIfRunning()
            setPomodoroOpen(false)
        }
    })

    document.addEventListener('addon-notes-command', () => {
        if (!notesOpen && notesContainer?.classList.contains('hidden')) {
            void enableAndShowNotes().then(() => {
                syncWidgetChrome()
                setNotesOpen(true)
            })
            return
        }
        setNotesOpen(!notesOpen)
    })

    document.addEventListener('addon-focus-command', (event: Event) => {
        const detail = (event as CustomEvent<{ minutes?: number; start?: boolean }>).detail
        const mins = detail?.minutes ?? 25
        if (detail?.start) {
            // Dispatch audio synchronously inside the originating user gesture stack
            document.dispatchEvent(new CustomEvent('addon-pomodoro-audio', { detail: { action: 'start' } }))
        }
        pomodoroContainer?.classList.remove('hidden')
        setPomodoroOpen(true)
        if (detail?.start) {
            void startPomodoroFocus(mins)
        } else {
            pomodoro(undefined, { on: true, mode: 'pomodoro', timeFor: { pomodoro: mins } })
        }
    })

    document.getElementById('linkblocks')?.addEventListener('click', (event) => {
        const anchor = (event.target as HTMLElement | null)?.closest<HTMLAnchorElement>('a[href]')
        if (anchor?.href) {
            recordLinkFrecency(anchor.href)
        }
    })
    document.getElementById('linkblocks')?.addEventListener('auxclick', (event) => {
        if (event.button !== 1) return
        const anchor = (event.target as HTMLElement | null)?.closest<HTMLAnchorElement>('a[href]')
        if (anchor?.href) {
            recordLinkFrecency(anchor.href)
        }
    })

    document.addEventListener('keydown', onWidgetKeydown, true)
}

function watchWidgetState(): void {
    const observer = new MutationObserver(() => {
        syncWidgetChrome()
        queuePopupLayout()
    })

    for (const node of [notesContainer, quotesContainer, pomodoroContainer, searchContainer]) {
        if (node) {
            observer.observe(node, { attributes: true, attributeFilter: ['class'] })
        }
    }

    const gridObserver = new MutationObserver(() => {
        stripOverlayWidgetsFromGrid()
    })

    gridObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] })

    const settings = document.getElementById('settings')
    if (settings) {
        new MutationObserver(() => {
            syncSettingsInert()
        }).observe(settings, { attributes: true, attributeFilter: ['class'] })
    }

    // Quotes and the group bar clear the popup by its real box
    watchPopupLayout()
}

export function computeQuotesClearancePx(
    quotesHeight: number,
    bottomOffsetPx: number,
    minGapPx = 40,
): number {
    if (!Number.isFinite(quotesHeight) || quotesHeight <= 0) {
        return 0
    }
    return Math.ceil(quotesHeight + Math.max(0, bottomOffsetPx) + minGapPx)
}

function syncQuotesClearance(): void {
    const iface = document.getElementById('interface')
    const quotes = document.getElementById('quotes_container')
    if (!iface) {
        return
    }

    if (quotes && !quotes.classList.contains('hidden') && quotes.offsetHeight > 0) {
        const bottomOffsetPx = Math.round(1.1 * bodyFontPx())
        const clearance = computeQuotesClearancePx(quotes.offsetHeight, bottomOffsetPx, 40)
        const nextValue = `${clearance}px`
        if (iface.style.getPropertyValue('--addon-quotes-clearance') !== nextValue) {
            iface.style.setProperty('--addon-quotes-clearance', nextValue)
            document.dispatchEvent(new CustomEvent('addon-quotes-clearance-changed'))
        }
        return
    }

    if (iface.style.getPropertyValue('--addon-quotes-clearance')) {
        iface.style.removeProperty('--addon-quotes-clearance')
        document.dispatchEvent(new CustomEvent('addon-quotes-clearance-changed'))
    }
}

const POPUP_GAP = 12
let popupLayoutQueued = false

function watchPopupLayout(): void {
    const popup = document.getElementById('popup')
    if (popup) {
        const publish = (): void => {
            // On body, because the quotes element gets replaced during startup
            const height = popup.classList.contains('shown') ? popup.offsetHeight : 0
            document.body.style.setProperty('--addon-popup-height', `${height}px`)
            queuePopupLayout()
        }

        publish()
        new ResizeObserver(publish).observe(popup)
        new MutationObserver(publish).observe(popup, { attributes: true, attributeFilter: ['class'] })
    }

    const linkblocks = document.getElementById('linkblocks')
    if (linkblocks) {
        new ResizeObserver(queuePopupLayout).observe(linkblocks)
        new MutationObserver(queuePopupLayout).observe(linkblocks, {
            attributes: true,
            attributeFilter: ['class', 'style'],
            childList: true,
            subtree: true,
        })
    }

    const quotes = document.getElementById('quotes_container')
    if (quotes) {
        new ResizeObserver(queuePopupLayout).observe(quotes)
        new MutationObserver(queuePopupLayout).observe(quotes, {
            attributes: true,
            attributeFilter: ['class'],
            childList: true,
            subtree: true,
        })
    }

    globalThis.addEventListener('resize', queuePopupLayout, { passive: true })
    syncQuotesClearance()
    queuePopupLayout()
}

function queuePopupLayout(): void {
    if (popupLayoutQueued) {
        return
    }

    popupLayoutQueued = true
    requestAnimationFrame(() => {
        popupLayoutQueued = false
        placeAroundPopup()
    })
}

function placeAroundPopup(): void {
    const body = document.body
    const popup = document.getElementById('popup')
    const quotes = document.getElementById('quotes_container')
    const linkblocks = document.getElementById('linkblocks')
    const mini = document.getElementById('link-mini')
    const weather = document.getElementById('weather')

    body.classList.remove('addon-popup-tight-slot')
    body.style.removeProperty('--addon-quotes-left')
    body.style.removeProperty('--addon-quotes-right')
    body.style.removeProperty('--addon-quotes-bottom')

    syncQuotesClearance()

    if (!popup?.classList.contains('shown')) {
        body.style.setProperty('--addon-group-lift', '0px')
        return
    }

    const popupBox = popup.getBoundingClientRect()
    if (popupBox.width < 1 || popupBox.height < 1) {
        return
    }

    placeQuotesAroundPopup(popupBox, quotes)
    placeGroupsAroundPopup(popupBox, quotes, linkblocks, mini, weather)
}

function placeQuotesAroundPopup(popupBox: DOMRect, quotes: HTMLElement | null): void {
    if (!quotes || quotes.classList.contains('hidden')) {
        return
    }

    const quotesBox = quotes.getBoundingClientRect()
    if (!boxesOverlap(popupBox, quotesBox, POPUP_GAP)) {
        return
    }

    const viewWidth = globalThis.innerWidth
    const viewHeight = globalThis.innerHeight
    const phone = viewWidth <= 600
    const font = bodyFontPx()
    const edge = (phone ? 2.75 : 6) * font
    const rightClear = phone ? edge : Math.max(edge, 5.5 * font)
    const roomRight = viewWidth - (popupBox.right + POPUP_GAP) - rightClear
    const minQuotes = Math.min(Math.max(quotesBox.width, 1), 12 * font)

    if (roomRight >= minQuotes && popupBox.right + POPUP_GAP < viewWidth * 0.72) {
        const left = Math.ceil(popupBox.right + POPUP_GAP)
        const centeredLeft = (viewWidth - quotesBox.width) / 2

        if (left <= centeredLeft) {
            return
        }

        // Keep the quotes centered when both sides can still clear the popup
        if (viewWidth - left - left >= minQuotes) {
            document.body.style.setProperty('--addon-quotes-left', `${left}px`)
            document.body.style.setProperty('--addon-quotes-right', `${left}px`)

            const centered = quotes.getBoundingClientRect()
            if (!boxesOverlap(popupBox, centered, POPUP_GAP)) {
                return
            }

            document.body.style.removeProperty('--addon-quotes-left')
            document.body.style.removeProperty('--addon-quotes-right')
        }

        document.body.style.setProperty('--addon-quotes-left', `${left}px`)
        document.body.style.setProperty('--addon-quotes-right', `${Math.ceil(rightClear)}px`)

        const moved = quotes.getBoundingClientRect()
        if (!boxesOverlap(popupBox, moved, POPUP_GAP)) {
            return
        }

        document.body.style.removeProperty('--addon-quotes-left')
        document.body.style.removeProperty('--addon-quotes-right')
    }

    const bottom = Math.ceil(viewHeight - popupBox.top + POPUP_GAP)
    document.body.style.setProperty('--addon-quotes-bottom', `${bottom}px`)
}

function placeGroupsAroundPopup(
    popupBox: DOMRect,
    quotes: HTMLElement | null,
    linkblocks: HTMLElement | null,
    mini: HTMLElement | null,
    weather: HTMLElement | null,
): void {
    if (!linkblocks?.classList.contains('with-groups') || !mini) {
        return
    }

    // Measure the untransformed layout. A transform can lag behind the CSS variable.
    const applied = appliedLift(linkblocks)
    let miniBox = layoutRect(mini.getBoundingClientRect(), applied)
    const quotesBox = quotes && !quotes.classList.contains('hidden') ? quotes.getBoundingClientRect() : null
    const hitsPopup = boxesOverlap(miniBox, popupBox, POPUP_GAP)
    const hitsQuotes = !!quotesBox && boxesOverlap(miniBox, quotesBox, POPUP_GAP)

    if (!hitsPopup && !hitsQuotes) {
        document.body.style.setProperty('--addon-group-lift', '0px')
        return
    }

    let obstacleTop = popupBox.top
    if (quotesBox && boxesOverlapX(miniBox, quotesBox, POPUP_GAP)) {
        obstacleTop = Math.min(obstacleTop, quotesBox.top)
    }

    let lift = miniBox.bottom - obstacleTop + POPUP_GAP
    if (lift <= 0) {
        document.body.style.setProperty('--addon-group-lift', '0px')
        return
    }

    // The weather box is taller than its text, so the floor follows the visible lines
    const weatherBottom = weather && !weather.classList.contains('he_hidden') ? visibleBottom(weather) : 0
    let blocksBox = layoutRect(linkblocks.getBoundingClientRect(), applied)
    let gap = POPUP_GAP

    if (weatherBottom > 0 && blocksBox.top - lift < weatherBottom + gap) {
        document.body.classList.add('addon-popup-tight-slot')
        gap = 4
        miniBox = layoutRect(mini.getBoundingClientRect(), applied)
        blocksBox = layoutRect(linkblocks.getBoundingClientRect(), applied)
        obstacleTop = popupBox.top
        if (quotesBox && boxesOverlapX(miniBox, quotesBox, gap)) {
            obstacleTop = Math.min(obstacleTop, quotesBox.top)
        }
        lift = miniBox.bottom - obstacleTop + gap
    }

    if (weatherBottom > 0) {
        lift = Math.min(lift, Math.max(0, blocksBox.top - (weatherBottom + gap)))
    }

    document.body.style.setProperty('--addon-group-lift', `${Math.max(0, Math.ceil(lift))}px`)
}

function boxesOverlap(a: DOMRect, b: DOMRect, gap: number): boolean {
    return a.left < b.right + gap && b.left < a.right + gap && a.top < b.bottom + gap && b.top < a.bottom + gap
}

function boxesOverlapX(a: DOMRect, b: DOMRect, gap: number): boolean {
    return a.left < b.right + gap && b.left < a.right + gap
}

function appliedLift(linkblocks: HTMLElement): number {
    const transform = getComputedStyle(linkblocks).transform
    if (!transform || transform === 'none') {
        return 0
    }

    const matrix = transform.match(/^matrix\((.+)\)$/)
    if (!matrix) {
        return 0
    }

    const shift = Number.parseFloat(matrix[1].split(',')[5] ?? '0')
    return Number.isFinite(shift) ? -shift : 0
}

function layoutRect(rect: DOMRect, lift: number): DOMRect {
    return new DOMRect(rect.x, rect.y + lift, rect.width, rect.height)
}

function visibleBottom(element: HTMLElement): number {
    const box = element.getBoundingClientRect()
    let bottom = box.height > 0 ? box.top : 0

    for (const child of element.querySelectorAll('*')) {
        const rect = child.getBoundingClientRect()
        if (rect.height > 0 && rect.width > 0) {
            bottom = Math.max(bottom, rect.bottom)
        }
    }

    return bottom
}

function bodyFontPx(): number {
    const value = Number.parseFloat(getComputedStyle(document.body).fontSize)
    return Number.isFinite(value) ? value : 16
}

function onWidgetKeydown(event: KeyboardEvent): void {
    if (isComposingEvent(event)) {
        return
    }

    if (event.code === 'Escape' && (searchOpen || notesOpen || pomodoroOpen)) {
        // Bonjourr closes its own context menu first
        if (document.querySelector('#contextmenu[open]')) {
            return
        }

        if (event.repeat) {
            // Holding the key only closes one layer
        } else if (pomodoroOpen) {
            pausePomodoroIfRunning()
            setPomodoroOpen(false)
        } else if (searchOpen) {
            setSearchOpen(false)
        } else {
            setNotesOpen(false)
        }

        event.preventDefault()
        event.stopImmediatePropagation()
        return
    }

    // Buffer rapid blind-typing while the lazy Spotlight chunk is still loading
    if (
        searchOpen &&
        !spotlightMod?.isSpotlightOpen() &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
    ) {
        if (event.key === 'Backspace') {
            pendingSeed = pendingSeed.slice(0, -1)
            event.preventDefault()
            event.stopImmediatePropagation()
            return
        }
        if (event.key.length === 1) {
            pendingSeed += event.key
            event.preventDefault()
            event.stopImmediatePropagation()
            return
        }
    }

    const settingsEl = document.getElementById('settings')
    const settingsOpen = !!settingsEl?.classList.contains('shown')
    const targetInHiddenSettings = !settingsOpen && event.target instanceof Node && !!settingsEl?.contains(event.target)
    const soundscapePanel = document.getElementById('addon-soundscape-panel')
    const targetIsRange = event.target instanceof HTMLInputElement && event.target.type === 'range'
    const result = resolveLauncherKey({
        key: event.key,
        code: event.code,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        altKey: event.altKey,
        shiftKey: event.shiftKey,
        repeat: event.repeat,
        isComposing: event.isComposing,
        keyCode: event.keyCode,
        typing: targetInHiddenSettings || targetIsRange ? false : isTypingTarget(event.target),
        typingSpotlight: event.target === document.getElementById('addon-spotlight-input'),
        settingsOpen,
        contextMenuOpen: !!document.querySelector('#contextmenu[open]') ||
            document.body.classList.contains('addon-quick-add-open'),
        soundscapeOpen: !!soundscapePanel && !soundscapePanel.hidden,
        searchOpen,
        pomodoroOpen,
        notesOpen,
    })

    if (!result) {
        return
    }

    event.preventDefault()
    event.stopImmediatePropagation()

    if (result.action === 'toggle') {
        setSearchOpen(!searchOpen)
        return
    }
    setSearchOpen(true, result.seed)
}

function isComposingEvent(event: KeyboardEvent): boolean {
    return event.isComposing || event.keyCode === 229
}

function loadSpotlight(): Promise<SpotlightModule> {
    if (spotlightMod) {
        return Promise.resolve(spotlightMod)
    }
    if (!spotlightLoad) {
        spotlightLoad = import('./spotlight.ts').then((mod) => {
            spotlightMod = mod
            return mod
        })
    }
    return spotlightLoad
}

function setNotesOpen(open: boolean): void {
    notesOpen = open && !notesContainer?.classList.contains('hidden')
    document.body.classList.toggle('addon-notes-open', notesOpen)
    document.getElementById('addon-notes-toggle')?.classList.toggle('is-active', notesOpen)

    if (notesOpen) {
        document.dispatchEvent(new CustomEvent('addon-overlay-open', { detail: { source: 'notes' } }))
        setSearchOpen(false)
        focusNotesEditor()
    } else if (document.activeElement instanceof HTMLElement && notesContainer?.contains(document.activeElement)) {
        document.activeElement.blur()
    }
}

function focusNotesEditor(): void {
    const focus = () => {
        if (notesOpen && !notesContainer?.contains(document.activeElement)) {
            notesContainer?.querySelector<HTMLElement>('#pocket-editor [contenteditable="true"]')?.focus({
                preventScroll: true,
            })
        }
    }

    requestAnimationFrame(focus)
    globalThis.setTimeout(focus, 40)
}

function setPomodoroOpen(open: boolean): void {
    pomodoroOpen = open && !pomodoroContainer?.classList.contains('hidden')
    document.getElementById('addon-pomodoro-toggle')?.classList.toggle('is-active', pomodoroOpen)
    globalThis.clearTimeout(pomodoroFadeTimer)

    if (pomodoroOpen) {
        document.dispatchEvent(new CustomEvent('addon-overlay-open', { detail: { source: 'pomodoro' } }))
        setNotesOpen(false)
        setSearchOpen(false)
        document.body.classList.add('addon-pomodoro-shown')
        revealPomodoro()
        return
    }

    document.body.classList.remove('addon-pomodoro-open')
    hidePomodoroChrome()
}

function pomodoroFadeMs(): number {
    return globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : POMODORO_FADE_MS
}

function revealPomodoro(): void {
    const show = () => {
        if (pomodoroOpen) {
            document.body.classList.add('addon-pomodoro-open')
        }
    }

    if (pomodoroFadeMs() === 0) {
        show()
        return
    }

    requestAnimationFrame(() => {
        requestAnimationFrame(show)
    })
}

function hidePomodoroChrome(): void {
    const hide = () => {
        if (!pomodoroOpen) {
            document.body.classList.remove('addon-pomodoro-shown')
        }
    }

    if (pomodoroFadeMs() === 0) {
        hide()
        return
    }

    pomodoroFadeTimer = globalThis.setTimeout(hide, pomodoroFadeMs())
}

function setSearchOpen(open: boolean, seed = ''): void {
    searchOpen = open
    document.getElementById('addon-search-toggle')?.classList.toggle('is-active', open)

    if (open) {
        markSpotlightOnboarded()
        syncFirstRunHint()
        document.dispatchEvent(new CustomEvent('addon-overlay-open', { detail: { source: 'search' } }))
        setNotesOpen(false)
        if (spotlightMod) {
            pendingSeed = ''
            spotlightMod.openSpotlight(seed)
            return
        }
        pendingSeed = seed
        void loadSpotlight().then((mod) => {
            if (searchOpen) {
                const initial = pendingSeed
                pendingSeed = ''
                mod.openSpotlight(initial)
            }
        })
        return
    }

    pendingSeed = ''
    document.body.classList.remove('addon-search-open')
    spotlightMod?.closeSpotlight()
}

document.addEventListener('addon-spotlight-closed', () => {
    searchOpen = false
    pendingSeed = ''
    document.getElementById('addon-search-toggle')?.classList.remove('is-active')
})

function syncWidgetChrome(): void {
    const notesOn = !!notesContainer && !notesContainer.classList.contains('hidden')
    const pomodoroOn = !!pomodoroContainer && !pomodoroContainer.classList.contains('hidden')

    document.getElementById('addon-notes-toggle')?.classList.toggle('is-available', notesOn)
    document.getElementById('addon-pomodoro-toggle')?.classList.toggle('is-available', pomodoroOn)
    // Spotlight command hub stays available even when native searchbar is disabled
    document.getElementById('addon-search-toggle')?.classList.add('is-available')

    if (!notesOn && notesOpen) {
        setNotesOpen(false)
    }

    if (!pomodoroOn && pomodoroOpen) {
        setPomodoroOpen(false)
    }

    if (spotlightMod && !spotlightMod.isSpotlightOpen() && searchOpen) {
        searchOpen = false
        document.getElementById('addon-search-toggle')?.classList.remove('is-active')
    }
}

function stripOverlayWidgetsFromGrid(): void {
    const current = document.documentElement.style.getPropertyValue('--grid').trim()

    if (!current) {
        return
    }

    const next = stripGridAreas(current)

    if (!next || next === current) {
        return
    }

    document.documentElement.style.setProperty('--grid', next)
}

function stripGridAreas(value: string): string {
    const rows = [...value.matchAll(/'([^']*)'/g)].map((match) => match[1].trim().split(/\s+/))

    if (rows.length === 0) {
        return value
    }

    const stripped = rows
        .map((row) => row.map((cell) => OVERLAY_WIDGETS.has(cell) ? '.' : cell))
        .filter((row) => row.some((cell) => cell !== '.'))

    if (stripped.length === 0) {
        return value
    }

    return stripped.map((row) => `'${row.join(' ')}'`).join(' ')
}
