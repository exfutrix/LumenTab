import { initblocks } from '../features/links/index.ts'
import { getLinksInGroup } from '../features/links/helpers.ts'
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

export function computeMaxLinkSlotHeight(
    viewportHeight: number,
    occupiedHeight: number,
    minHeight = 120,
): number {
    return Math.max(minHeight, Math.floor(viewportHeight - occupiedHeight))
}

export const MAX_VISIBLE_LINK_ROWS = 2

export function estimateFixedSlotHeight(
    itemHeight: number,
    rowGap: number,
    maxRows = MAX_VISIBLE_LINK_ROWS,
    listBorderExtra = 2,
): number {
    if (!Number.isFinite(itemHeight) || itemHeight <= 0) {
        return 0
    }
    const safeRows = Math.max(1, Math.round(maxRows))
    return Math.ceil(safeRows * itemHeight + (safeRows - 1) * Math.max(0, rowGap) + listBorderExtra)
}

export function computeTargetSlotRows(
    maxGroupLinks: number,
    linksPerRow: number,
    maxVisibleRows = MAX_VISIBLE_LINK_ROWS,
): number {
    if (!Number.isFinite(maxGroupLinks) || maxGroupLinks <= 0) {
        return 1
    }
    const safeRow = Math.max(1, Math.round(Number.isFinite(linksPerRow) ? linksPerRow : 6))
    const neededRows = Math.max(1, Math.ceil(maxGroupLinks / safeRow))
    return Math.min(Math.max(1, Math.round(maxVisibleRows)), neededRows)
}

export function estimateSlotHeightFromCount(
    maxLinks: number,
    linksPerRow: number,
    itemHeight: number,
    rowGap: number,
    listBorderExtra = 2,
): number {
    if (!Number.isFinite(maxLinks) || maxLinks <= 0 || !Number.isFinite(itemHeight) || itemHeight <= 0) {
        return 0
    }
    const safeRow = Math.max(1, Math.round(Number.isFinite(linksPerRow) ? linksPerRow : 6))
    const rows = Math.max(1, Math.ceil(maxLinks / safeRow))
    return Math.ceil(rows * itemHeight + (rows - 1) * Math.max(0, rowGap) + listBorderExtra)
}

const domlinkblocks = document.getElementById('linkblocks') as HTMLDivElement | null
const domlinkmini = document.getElementById('link-mini') as HTMLDivElement | null
const wheelGate = createWheelGateState()

let measureQueued = false
let ready = false
let mouseWheelOnGroups = true
let collapsed = readCollapsed()
let switchGen = 0
let capsule: HTMLSpanElement | null = null
let resizeTimer: ReturnType<typeof setTimeout> | undefined
let countsSyncTimer: ReturnType<typeof setTimeout> | undefined
let cachedGroupCounts = new Map<string, number>()
let totalCachedLinks = 0
let lastLayoutStyleKey = ''
let lastItemHeight = 0
let lastRowGap = 0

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
    document.addEventListener('addon-links-layout-changed', () => {
        if (!ready) {
            return
        }
        refreshSlotHeight()
        moveCapsule(false)
    })
    document.addEventListener('addon-quotes-clearance-changed', () => {
        if (!ready) {
            return
        }
        refreshSlotHeight()
    })
    document.addEventListener('addon-links-added', () => {
        scheduleCountsSync(80)
    })
    watchLinks(domlinkblocks)
    refreshWheelSetting()
    globalThis.addEventListener('storage', refreshWheelSetting)
    if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
        chrome.storage.onChanged.addListener((changes) => {
            refreshWheelSetting()
            if (Object.keys(changes).some((key) => key === 'linkgroups' || key.startsWith('links'))) {
                scheduleCountsSync(120)
            }
        })
    }
    waitForLinks().then(async () => {
        await refreshGroupLinkCounts(false)
        ready = true
        applyCollapsedState()
        refreshSlotHeight()
        moveCapsule(false)
    })
})

function bindGroupSwitch(mini: HTMLDivElement): void {
    mini.addEventListener('click', onGroupClick, true)
    mini.addEventListener('wheel', onGroupWheel, { capture: true, passive: false })
}

function watchLinks(blocks: HTMLDivElement): void {
    const observer = new MutationObserver((records) => {
        if (!ready) {
            return
        }

        if (domlinkmini) {
            ensureCapsule(domlinkmini)
        }
        queueMeasure()
        if (records.some((r) => !domlinkmini?.contains(r.target))) {
            scheduleCountsSync(200)
        }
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
        refreshSlotHeight()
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
            refreshSlotHeight()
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
    void applySelectedGroup(button, gen)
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

    const buttons = domlinkmini?.querySelectorAll<HTMLButtonElement>('.link-title:not(.add-group)') ?? []
    for (const btn of buttons) {
        if (btn.classList.contains('selected-group')) {
            btn.setAttribute('aria-expanded', shouldCollapse ? 'false' : 'true')
            btn.title = shouldCollapse
                ? addonText('点击展开链接', 'Click to expand links')
                : addonText('点击折叠链接', 'Click to collapse links')
        } else {
            btn.removeAttribute('aria-expanded')
            btn.removeAttribute('title')
        }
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
    const alreadyReady = capsule.classList.contains('is-ready')
    const changed = capsule.style.width !== width ||
        capsule.style.height !== height ||
        capsule.style.transform !== transform

    if (alreadyReady && !changed) {
        return
    }

    if (!animate && alreadyReady) {
        capsule.classList.add('is-instant')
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

    if (!alreadyReady) {
        requestAnimationFrame(() => {
            setCapsuleReady(true)
        })
        return
    }

    if (!animate) {
        void capsule.offsetWidth
        capsule.classList.remove('is-instant')
    }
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

async function refreshGroupLinkCounts(recompute = true): Promise<void> {
    const data = await storage.sync.get() as Sync
    const nextCounts = new Map<string, number>()
    const groups = Array.isArray(data.linkgroups?.groups) ? data.linkgroups.groups : []
    const pinned = Array.isArray(data.linkgroups?.pinned) ? data.linkgroups.pinned : []

    let total = 0
    for (const group of groups) {
        if (pinned.includes(group)) {
            continue
        }
        const count = getLinksInGroup(data, group).length
        nextCounts.set(group, count)
        total += count
    }

    let changed = nextCounts.size !== cachedGroupCounts.size || total !== totalCachedLinks
    if (!changed) {
        for (const [key, count] of nextCounts) {
            if (cachedGroupCounts.get(key) !== count) {
                changed = true
                break
            }
        }
    }

    if (changed || cachedGroupCounts.size === 0) {
        cachedGroupCounts = nextCounts
        totalCachedLinks = total
        if (recompute && ready) {
            refreshSlotHeight()
        }
    }
}

function scheduleCountsSync(delayMs = 150): void {
    globalThis.clearTimeout(countsSyncTimer)
    countsSyncTimer = globalThis.setTimeout(() => {
        void refreshGroupLinkCounts(true)
    }, delayMs)
}

function measureMaxSlotHeight(): number {
    const viewportHeight = globalThis.innerHeight
    if (!(viewportHeight > 0)) {
        return Number.POSITIVE_INFINITY
    }

    let occupied = 8
    const iface = document.getElementById('interface')
    let rowGap = 0
    if (iface) {
        const styles = getComputedStyle(iface)
        occupied += Number.parseFloat(styles.paddingTop) || 0
        occupied += Number.parseFloat(styles.paddingBottom) || 0
        rowGap = Number.parseFloat(styles.rowGap) || 0
    }

    let visibleFlowRows = 0
    const timeEl = document.getElementById('time')
    if (timeEl && !timeEl.classList.contains('hidden')) {
        occupied += timeEl.offsetHeight
        visibleFlowRows += 1
    }

    const mainEl = document.getElementById('main')
    if (mainEl && !mainEl.classList.contains('hidden')) {
        occupied += mainEl.offsetHeight
        visibleFlowRows += 1
    }

    if (domlinkblocks && !domlinkblocks.classList.contains('hidden')) {
        visibleFlowRows += 1
        for (const pinned of domlinkblocks.querySelectorAll<HTMLElement>('.link-group.pinned')) {
            const pStyle = getComputedStyle(pinned)
            occupied += pinned.offsetHeight + (Number.parseFloat(pStyle.marginBottom) || 0)
        }
        if (domlinkblocks.classList.contains('with-groups') && domlinkmini) {
            occupied += domlinkmini.offsetHeight
        }
    }

    occupied += rowGap * Math.max(0, visibleFlowRows - 1)
    return computeMaxLinkSlotHeight(viewportHeight, occupied, 120)
}

function refreshSlotHeight(): void {
    if (!domlinkblocks) {
        return
    }

    if (domlinkblocks.classList.contains('hidden')) {
        domlinkblocks.classList.remove('addon-slot-scrollable')
        domlinkblocks.style.removeProperty('--addon-group-slot-height')
        domlinkblocks.style.removeProperty('--addon-group-slot-max-height')
        return
    }

    const styleClass =
        ['large', 'medium', 'small', 'inline', 'text'].find((s) => domlinkblocks.classList.contains(s)) ?? 'large'
    const hasTitles = domlinkblocks.classList.contains('titles')
    const fontSize = getComputedStyle(domlinkblocks).fontSize
    const styleKey = `${styleClass}|${hasTitles ? 't' : 'n'}|${fontSize}`
    if (styleKey !== lastLayoutStyleKey) {
        lastLayoutStyleKey = styleKey
        lastItemHeight = 0
        lastRowGap = 0
    }

    const currentHeight = measureSelectedGroup()
    const list = domlinkblocks.querySelector<HTMLElement>('.link-group:not(.pinned) > .link-list')
    let currentLinkCount = 0
    if (list) {
        const items = list.querySelectorAll<HTMLElement>('.link')
        currentLinkCount = items.length
        for (const item of items) {
            if (item.offsetHeight > lastItemHeight) {
                lastItemHeight = item.offsetHeight
            }
        }
        if (items.length > 0) {
            const listStyles = getComputedStyle(list)
            lastRowGap = Number.parseFloat(listStyles.rowGap) || 0
        }
    }

    if (totalCachedLinks === 0 && currentLinkCount === 0) {
        domlinkblocks.classList.remove('addon-slot-scrollable')
        domlinkblocks.style.removeProperty('--addon-group-slot-height')
        domlinkblocks.style.removeProperty('--addon-group-slot-max-height')
        return
    }

    const row = Number.parseInt(document.documentElement.style.getPropertyValue('--links-row') || '6', 10) || 6
    let maxGroupLinks = currentLinkCount
    for (const count of cachedGroupCounts.values()) {
        if (count > maxGroupLinks) {
            maxGroupLinks = count
        }
    }
    const targetRows = computeTargetSlotRows(maxGroupLinks, row, MAX_VISIBLE_LINK_ROWS)
    const rowTarget = estimateFixedSlotHeight(lastItemHeight, lastRowGap, targetRows)
    const maxViewportSlot = measureMaxSlotHeight()
    let slotCap = rowTarget > 0 ? rowTarget : currentHeight
    if (currentLinkCount <= row * targetRows && currentHeight > slotCap) {
        slotCap = currentHeight
    }
    if (Number.isFinite(maxViewportSlot)) {
        slotCap = Math.min(slotCap, maxViewportSlot)
    }

    applySlotHeight(slotCap, currentHeight)
}

function measureSelectedGroup(): number {
    if (!domlinkblocks) {
        return 0
    }

    const group = domlinkblocks.querySelector<HTMLElement>('.link-group:not(.pinned)')

    if (!group) {
        return 0
    }

    const previousHeight = domlinkblocks.style.getPropertyValue('--addon-group-slot-height')
    const previousMax = domlinkblocks.style.getPropertyValue('--addon-group-slot-max-height')
    const wasScrollable = domlinkblocks.classList.contains('addon-slot-scrollable')

    domlinkblocks.classList.remove('addon-slot-scrollable')
    domlinkblocks.style.removeProperty('--addon-group-slot-max-height')
    domlinkblocks.style.setProperty('--addon-group-slot-height', '0px')
    const height = group.offsetHeight

    if (previousHeight) {
        domlinkblocks.style.setProperty('--addon-group-slot-height', previousHeight)
    } else {
        domlinkblocks.style.removeProperty('--addon-group-slot-height')
    }
    if (previousMax) {
        domlinkblocks.style.setProperty('--addon-group-slot-max-height', previousMax)
    }
    if (wasScrollable) {
        domlinkblocks.classList.add('addon-slot-scrollable')
    }

    return height
}

function applySlotHeight(slotCap: number, currentNaturalHeight: number): void {
    if (!domlinkblocks) {
        return
    }

    const needsScroll = slotCap > 0 && currentNaturalHeight > slotCap + 4
    if (needsScroll) {
        domlinkblocks.style.setProperty('--addon-group-slot-max-height', `${slotCap}px`)
        domlinkblocks.classList.add('addon-slot-scrollable')
    } else {
        domlinkblocks.classList.remove('addon-slot-scrollable')
        domlinkblocks.style.removeProperty('--addon-group-slot-max-height')
    }

    if (slotCap > 0) {
        domlinkblocks.style.setProperty('--addon-group-slot-height', `${slotCap}px`)
    } else {
        domlinkblocks.style.removeProperty('--addon-group-slot-height')
    }
}

function readCollapsed(): boolean {
    return readAddonConfig().groupSwitch.collapsed
}
