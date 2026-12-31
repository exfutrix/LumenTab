import { initblocks } from '../features/links/index.ts'
import { storage } from '../storage.ts'
import { readAddonConfig, setGroupCollapsedPref } from './addon-store.ts'
import { showAddonToast } from './addon-toast.ts'
import { addonText } from './addon-i18n.ts'

import type { Sync } from '../../types/sync.ts'

export interface WheelGateState {
    accum: number
    lastTs: number
    cooldownUntil: number
}

export const GROUP_WHEEL_THRESHOLD = 48
export const GROUP_WHEEL_COOLDOWN_MS = 260
export const GROUP_WHEEL_RESET_GAP_MS = 220

export function createWheelGateState(): WheelGateState {
    return {
        accum: 0,
        lastTs: 0,
        cooldownUntil: 0,
    }
}

export function stepGroupWheel(
    state: WheelGateState,
    deltaY: number,
    deltaMode: number,
    now: number,
    threshold = GROUP_WHEEL_THRESHOLD,
    cooldownMs = GROUP_WHEEL_COOLDOWN_MS,
    resetGapMs = GROUP_WHEEL_RESET_GAP_MS,
): -1 | 0 | 1 {
    const delta = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 120 : deltaY
    if (!Number.isFinite(delta) || delta === 0) {
        return 0
    }
    if (now < state.cooldownUntil) {
        state.accum = 0
        return 0
    }
    if (now - state.lastTs > resetGapMs || (state.accum !== 0 && Math.sign(delta) !== Math.sign(state.accum))) {
        state.accum = 0
    }
    state.accum += delta
    state.lastTs = now
    if (Math.abs(state.accum) >= threshold) {
        const direction: -1 | 1 = state.accum > 0 ? 1 : -1
        state.accum = 0
        state.cooldownUntil = now + cooldownMs
        return direction
    }
    return 0
}

const domlinkblocks = document.getElementById('linkblocks') as HTMLDivElement | null
const domlinkmini = document.getElementById('link-mini') as HTMLDivElement | null
const wheelGate = createWheelGateState()

let measuring = false
let slotHeight = 0
let measureQueued = false
let ready = false
let mouseWheelOnGroups = true
let collapsed = readCollapsed()
let switchGen = 0
let capsule: HTMLSpanElement | null = null
let resizeTimer: ReturnType<typeof setTimeout> | undefined

queueMicrotask(() => {
    if (!(domlinkblocks && domlinkmini)) {
        return
    }

    if (collapsed) {
        domlinkblocks.classList.add('addon-groups-collapsed')
    }

    ensureCapsule(domlinkmini)
    bindGroupSwitch(domlinkmini)
    document.addEventListener('addon-group-command', onGroupCommand)
    document.addEventListener('addon-lang-changed', () => {
        applyCollapsedState()
    })
    watchLinks(domlinkblocks)
    refreshWheelSetting()
    globalThis.addEventListener('storage', refreshWheelSetting)
    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
        chrome.storage.onChanged.addListener(() => {
            refreshWheelSetting()
        })
    }
    waitForLinks().then(() => {
        ready = true
        applyCollapsedState()
        refreshSlotHeight(true)
        moveCapsule(false)
    })
})

function bindGroupSwitch(mini: HTMLDivElement): void {
    mini.addEventListener('click', onGroupClick, true)
    mini.addEventListener('wheel', onGroupWheel, { capture: true, passive: false })
}

function watchLinks(blocks: HTMLDivElement): void {
    const observer = new MutationObserver(() => {
        if (!ready || measuring) {
            return
        }

        if (domlinkmini) {
            ensureCapsule(domlinkmini)
        }
        queueMeasure()
        moveCapsule(true)
    })

    observer.observe(blocks, { childList: true, subtree: true })
    observer.observe(domlinkmini as HTMLDivElement, { childList: true, subtree: true })

    let prevWithGroups = blocks.classList.contains('with-groups')
    let prevHidden = blocks.classList.contains('hidden')
    const classObserver = new MutationObserver(() => {
        const withGroups = blocks.classList.contains('with-groups')
        const hidden = blocks.classList.contains('hidden')
        if (withGroups === prevWithGroups && hidden === prevHidden) {
            return
        }
        prevWithGroups = withGroups
        prevHidden = hidden
        if (!ready) {
            return
        }
        if (domlinkmini) {
            ensureCapsule(domlinkmini)
        }
        applyCollapsedState()
        refreshSlotHeight(withGroups && !hidden)
        moveCapsule(false)
    })
    classObserver.observe(blocks, { attributes: true, attributeFilter: ['class'] })

    globalThis.addEventListener('resize', () => {
        if (!ready) {
            return
        }

        moveCapsule(false)
        globalThis.clearTimeout(resizeTimer)
        resizeTimer = globalThis.setTimeout(() => {
            slotHeight = 0
            refreshSlotHeight(true)
        }, 200)
    })

    document.fonts.addEventListener('loadingdone', () => {
        if (ready) {
            queueMeasure()
            moveCapsule(false)
        }
    })
}

function waitForLinks(): Promise<void> {
    return new Promise((resolve) => {
        const started = performance.now()

        const tick = (): void => {
            const hasGroup = !!document.querySelector('#linkblocks .link-group')
            const hidden = !!document.querySelector('#linkblocks.hidden')
            const timedOut = performance.now() - started > 4000

            if (hasGroup || hidden || timedOut) {
                resolve()
                return
            }

            requestAnimationFrame(tick)
        }

        tick()
    })
}

function onGroupCommand(event: Event): void {
    const detail = (event as CustomEvent<{ action?: 'toggle-collapse' | 'expand' | 'select'; name?: string }>).detail
    if (!detail?.action) {
        return
    }
    if (detail.action === 'expand') {
        if (collapsed) {
            setCollapsed(false)
            applyCollapsedState()
            playEnterAnimation()
            refreshSlotHeight()
        }
        return
    }
    if (detail.action === 'toggle-collapse') {
        toggleCollapsed()
        return
    }
    if (detail.action === 'select' && detail.name) {
        const buttons = Array.from(
            document.querySelectorAll<HTMLButtonElement>('.link-title:not(.add-group)[data-group]'),
        )
        const target = buttons.find((btn) =>
            btn.dataset.group === detail.name || btn.textContent?.trim() === detail.name
        )
        if (target) {
            switchToGroup(target)
        }
    }
}

function onGroupClick(event: Event): void {
    const button = (event.target as HTMLElement | null)?.closest('button')

    if (!(button instanceof HTMLButtonElement) || button.classList.contains('add-group')) {
        return
    }

    if (!button.dataset.group) {
        return
    }

    event.preventDefault()
    event.stopImmediatePropagation()

    if (button.classList.contains('selected-group')) {
        toggleCollapsed()
        return
    }

    switchToGroup(button)
}

function onGroupWheel(event: Event): void {
    if (!mouseWheelOnGroups || !domlinkblocks?.classList.contains('with-groups')) {
        return
    }

    event.preventDefault()
    event.stopImmediatePropagation()

    const wheelEvent = event as WheelEvent
    const direction = stepGroupWheel(wheelGate, wheelEvent.deltaY, wheelEvent.deltaMode, performance.now())
    if (direction === 0) {
        return
    }

    const buttons = Array.from(
        document.querySelectorAll<HTMLButtonElement>('.link-title:not(.add-group)[data-group]'),
    )
    if (buttons.length === 0) {
        return
    }
    const index = buttons.findIndex((btn) => btn.classList.contains('selected-group'))
    const button = buttons[(index + direction + buttons.length) % buttons.length]

    if (button) {
        switchToGroup(button)
    }
}

function switchToGroup(button: HTMLButtonElement): void {
    if (!domlinkblocks || !!domlinkblocks.dataset.folderid) {
        return
    }

    const gen = ++switchGen

    setCollapsed(false)
    markSelected(button)
    moveCapsule(true)
    applySelectedGroup(button, gen)
}

async function applySelectedGroup(button: HTMLButtonElement, gen: number): Promise<void> {
    const data = await storage.sync.get()

    if (gen !== switchGen || !domlinkblocks) {
        return
    }

    const group = button.dataset.group ?? data.linkgroups.groups[0]
    data.linkgroups.selected = group
    storage.sync.set(data)
    initblocks(data)
    applyCollapsedState()
    playEnterAnimation()

    refreshSlotHeight()
    moveCapsule(true)
}

function refreshWheelSetting(): void {
    void storage.sync.get().then((data) => {
        mouseWheelOnGroups = data.advanced?.mouseWheelOnGroups ?? true
    })
}

function toggleCollapsed(): void {
    if (!domlinkblocks?.classList.contains('with-groups')) {
        return
    }

    const hasLinks = !!domlinkblocks.querySelector('.link-group:not(.pinned) .link')
    if (!hasLinks) {
        if (collapsed) {
            setCollapsed(false)
            applyCollapsedState()
        }
        showAddonToast(
            addonText(
                '当前分组暂无链接，点右上角搜索或按 Ctrl+K 可添加',
                'No links in this group yet — press Ctrl+K or click search to add',
            ),
        )
        return
    }

    switchGen += 1
    setCollapsed(!collapsed)
    applyCollapsedState()

    if (!collapsed) {
        playEnterAnimation()
    }
}

function setCollapsed(next: boolean): void {
    collapsed = next
    setGroupCollapsedPref(next)
}

function applyCollapsedState(): void {
    if (!domlinkblocks) {
        return
    }

    const shouldCollapse = collapsed && domlinkblocks.classList.contains('with-groups')
    domlinkblocks.classList.toggle('addon-groups-collapsed', shouldCollapse)

    const selected = domlinkmini?.querySelector<HTMLButtonElement>('.link-title.selected-group')
    if (selected) {
        selected.setAttribute('aria-expanded', shouldCollapse ? 'false' : 'true')
        selected.title = shouldCollapse
            ? addonText('点击展开链接', 'Click to expand links')
            : addonText('点击折叠链接', 'Click to collapse links')
    }
}

function markSelected(button: HTMLButtonElement): void {
    for (const div of document.querySelectorAll<HTMLElement>('#link-mini button')) {
        div.classList.remove('selected-group')
    }

    button.classList.add('selected-group')
}

function playEnterAnimation(): void {
    if (!domlinkblocks || collapsed) {
        return
    }

    if (globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        domlinkblocks.classList.remove('addon-group-enter')
        return
    }

    domlinkblocks.classList.add('addon-group-enter')
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            domlinkblocks?.classList.remove('addon-group-enter')
        })
    })
}

function ensureCapsule(mini: HTMLDivElement): void {
    const host = mini.querySelector('div')

    if (!host) {
        return
    }

    capsule = host.querySelector('.addon-group-capsule')

    if (!capsule) {
        capsule = document.createElement('span')
        capsule.className = 'addon-group-capsule'
        capsule.setAttribute('aria-hidden', 'true')
        host.prepend(capsule)
    }
}

function moveCapsule(animate: boolean): void {
    if (!(domlinkmini && capsule)) {
        return
    }

    const host = domlinkmini.querySelector('div')
    const selected = domlinkmini.querySelector<HTMLElement>('.link-title.selected-group')

    if (!(host && selected) || !domlinkblocks?.classList.contains('with-groups')) {
        setCapsuleReady(false)
        return
    }

    const width = `${selected.offsetWidth}px`
    const height = `${selected.offsetHeight}px`
    const transform = `translate(${selected.offsetLeft}px, ${selected.offsetTop}px)`

    if (!animate) {
        setCapsuleReady(false)
    }

    if (capsule.style.width !== width) {
        capsule.style.width = width
    }

    if (capsule.style.height !== height) {
        capsule.style.height = height
    }

    if (capsule.style.transform !== transform) {
        capsule.style.transform = transform
    }

    if (!animate) {
        requestAnimationFrame(() => {
            setCapsuleReady(true)
        })
        return
    }

    setCapsuleReady(true)
}

function setCapsuleReady(readyState: boolean): void {
    capsule?.classList.toggle('is-ready', readyState)
}

function queueMeasure(): void {
    if (measureQueued) {
        return
    }

    measureQueued = true
    requestAnimationFrame(() => {
        measureQueued = false
        refreshSlotHeight()
        applyCollapsedState()
    })
}

function refreshSlotHeight(premeasureAll = false): void {
    if (!domlinkblocks) {
        return
    }

    if (!domlinkblocks.classList.contains('with-groups') || domlinkblocks.classList.contains('hidden')) {
        slotHeight = 0
        domlinkblocks.style.removeProperty('--addon-group-slot-height')
        return
    }

    if (premeasureAll) {
        premeasureGroups().then((maxHeight) => {
            applySlotHeight(Math.max(slotHeight, maxHeight, measureSelectedGroup()))
            applyCollapsedState()
            moveCapsule(false)
        })
        return
    }

    applySlotHeight(Math.max(slotHeight, measureSelectedGroup()))
}

async function premeasureGroups(): Promise<number> {
    if (!domlinkblocks) {
        return 0
    }

    measuring = true

    const gen = switchGen
    const data = structuredClone(await storage.sync.get()) as Sync

    // Rebuilding the links now would undo a switch or close an open folder
    if (gen !== switchGen || domlinkblocks.dataset.folderid) {
        measuring = false
        return 0
    }

    const selected = data.linkgroups.selected
    const groups = data.linkgroups.groups.filter((group) => !data.linkgroups.pinned.includes(group))
    const previousVisibility = domlinkblocks.style.visibility
    let maxHeight = 0

    if (!document.body.classList.contains('loading')) {
        domlinkblocks.style.visibility = 'hidden'
    }

    try {
        for (const group of groups) {
            data.linkgroups.selected = group
            initblocks(data)
            maxHeight = Math.max(maxHeight, measureSelectedGroup())
        }

        data.linkgroups.selected = selected
        initblocks(data)
    } finally {
        domlinkblocks.style.visibility = previousVisibility
        measuring = false
    }

    return maxHeight
}

function measureSelectedGroup(): number {
    if (!domlinkblocks) {
        return 0
    }

    const group = domlinkblocks.querySelector<HTMLElement>('.link-group:not(.pinned)')

    if (!group) {
        return 0
    }

    const previous = domlinkblocks.style.getPropertyValue('--addon-group-slot-height')
    domlinkblocks.style.setProperty('--addon-group-slot-height', '0px')
    const height = group.offsetHeight

    if (previous) {
        domlinkblocks.style.setProperty('--addon-group-slot-height', previous)
    } else {
        domlinkblocks.style.removeProperty('--addon-group-slot-height')
    }

    return height
}

function applySlotHeight(height: number): void {
    if (!domlinkblocks || height <= 0) {
        return
    }

    slotHeight = height
    domlinkblocks.style.setProperty('--addon-group-slot-height', `${height}px`)
}

function readCollapsed(): boolean {
    return readAddonConfig().groupSwitch.collapsed
}
