import { addonText } from './addon-i18n.ts'
import { AURORA_PRESETS } from '../features/backgrounds/aurora.ts'

export type SettingsTabId = 'general' | 'look' | 'widgets' | 'data'

const TAB_DEFS: ReadonlyArray<{ id: SettingsTabId; zh: string; en: string }> = [
    { id: 'general', zh: '常规', en: 'General' },
    { id: 'look', zh: '外观', en: 'Look' },
    { id: 'widgets', zh: '组件', en: 'Widgets' },
    { id: 'data', zh: '数据', en: 'Data' },
]

export const SKIP_RANGE_VAL_IDS = new Set([
    'i_notes-opacity',
    'i_analog-background-opacity',
    'i_analog-border-opacity',
])

let mounted = false
let activeTab: SettingsTabId = 'general'
let headerEl: HTMLDivElement | null = null
let titleEl: HTMLHeadingElement | null = null
let closeBtnEl: HTMLButtonElement | null = null
let tabsEl: HTMLDivElement | null = null
let tabCapsuleEl: HTMLSpanElement | null = null
let searchInputEl: HTMLInputElement | null = null
let emptyEl: HTMLParagraphElement | null = null
let linkMgrBtnEl: HTMLButtonElement | null = null
let jsonToggleBtnEl: HTMLButtonElement | null = null
const tabButtons = new Map<SettingsTabId, HTMLButtonElement>()
const rangeUpdaters: Array<() => void> = []

function isImeEvent(event: KeyboardEvent): boolean {
    return Boolean(event.isComposing || event.keyCode === 229)
}

export function formatRangeValueForId(id: string, rawValue: string): string {
    const val = Number.parseFloat(rawValue)
    if (!Number.isFinite(val)) return rawValue
    if (id === 'i_blur') return `${Math.round(val)}px`
    if (id === 'i_bright' || id === 'i_texture-opacity' || id === 'i_textshadow' || id === 'i_pmdr_volume') {
        return `${Math.round(val * 100)}%`
    }
    if (id === 'i_fadein' || id === 'i_background-loop-fade') return `${(val / 1000).toFixed(1)}s`
    if (id === 'i_background-vertical' || id === 'i_background-horizontal' || id === 'i_background-size') {
        return `${Math.round(val)}%`
    }
    if (id === 'i_background-video-zoom' || id === 'i_background-playback-speed') {
        return `${Number(val.toFixed(1))}×`
    }
    if (id === 'i_texture-size' || id === 'i_pagewidth') return `${Math.round(val)}px`
    if (id === 'i_icon_radius') return `${Number(val.toFixed(1))}em`
    if (
        id === 'i_size' || id === 'i_clocksize' || id === 'i_greetsize' || id === 'i_noteswidth' || id === 'i_pagegap'
    ) {
        return `${Number(val.toFixed(1))}`
    }
    if (id === 'i_row') return `${Math.round(val)}`
    return String(val)
}

function formatRangeValue(input: HTMLInputElement): string {
    return formatRangeValueForId(input.id, input.value)
}

function tagSectionPair(titleId: string, tab: SettingsTabId): void {
    const settings = document.getElementById('settings')
    if (!settings) return
    const title = settings.querySelector<HTMLElement>(`#${titleId}`)
    if (!title) return
    // If title lives inside a dedicated `.as` dropdown wrapper, tag that wrapper
    const parentAs = title.closest<HTMLElement>('.as')
    if (parentAs && parentAs.parentElement === settings) {
        parentAs.dataset.addonTab = tab
        return
    }
    title.dataset.addonTab = tab
    const next = title.nextElementSibling as HTMLElement | null
    if (next && next.classList.contains('param')) {
        next.dataset.addonTab = tab
    }
}

function tagSettingsSections(settings: HTMLElement): void {
    // General & Search (Spotlight)
    tagSectionPair('general_title', 'general')
    tagSectionPair('searchbar_title', 'general')

    // Look
    tagSectionPair('background_title', 'look')
    tagSectionPair('fonts_title', 'look')
    tagSectionPair('layout_title', 'look')

    // Widgets
    tagSectionPair('links_title', 'widgets')
    tagSectionPair('time_title', 'widgets')
    tagSectionPair('main_title', 'widgets')
    tagSectionPair('notes_title', 'widgets')
    tagSectionPair('quotes_title', 'widgets')
    tagSectionPair('pomodoro_title', 'widgets')

    // Data & advanced
    tagSectionPair('css_title', 'data')
    tagSectionPair('settings-management_title', 'data')

    const resetCard = settings.querySelector<HTMLElement>('#reset-settings')
    if (resetCard) resetCard.dataset.addonTab = 'data'

    const footer = settings.querySelector<HTMLElement>('#settings-footer')
    if (footer) footer.dataset.addonTab = 'data'
}

function placeTabCapsule(animate: boolean): void {
    if (!tabsEl || !tabCapsuleEl) return
    const target = tabButtons.get(activeTab)
    if (!target) return
    const width = target.offsetWidth
    const height = target.offsetHeight
    if (!width || !height) return

    const apply = () => {
        if (!tabCapsuleEl) return
        tabCapsuleEl.style.width = `${width}px`
        tabCapsuleEl.style.height = `${height}px`
        tabCapsuleEl.style.transform = `translate3d(${target.offsetLeft}px, ${target.offsetTop}px, 0)`
    }
    if (!animate) {
        tabCapsuleEl.classList.remove('is-ready')
        apply()
        void tabCapsuleEl.offsetWidth
        tabCapsuleEl.classList.add('is-ready')
        return
    }
    apply()
    tabCapsuleEl.classList.add('is-ready')
}

function setActiveTab(tab: SettingsTabId, animate = true): void {
    const settings = document.getElementById('settings')
    if (!settings) return
    activeTab = tab
    settings.dataset.activeTab = tab

    for (const [id, btn] of tabButtons.entries()) {
        const selected = id === tab
        btn.classList.toggle('is-active', selected)
        btn.setAttribute('aria-selected', selected ? 'true' : 'false')
    }

    if (searchInputEl && searchInputEl.value.trim()) {
        searchInputEl.value = ''
        applySearchFilter('')
    }

    if (tab === 'widgets') {
        document.dispatchEvent(new Event('addon-settings-widgets-open'))
    }

    if (tab === 'data') {
        document.dispatchEvent(new Event('addon-settings-json-open'))
    }

    requestAnimationFrame(() => placeTabCapsule(animate))
}

function syncMoreSectionState(section: HTMLElement): void {
    const toggle = section.querySelector<HTMLButtonElement>(':scope > .addon-set-more-toggle')
    const body = section.querySelector<HTMLElement>(':scope > .addon-set-more-body')
    const label = toggle?.querySelector<HTMLElement>('.addon-set-more-label')
    const isManualOpen = section.classList.contains('is-open')
    const isExpanded = isManualOpen || section.classList.contains('addon-set-search-open')
    if (body) body.hidden = !isExpanded
    if (toggle) toggle.setAttribute('aria-expanded', isExpanded ? 'true' : 'false')
    if (label) {
        label.textContent = isManualOpen
            ? addonText('收起更多选项', 'Less options')
            : addonText('更多选项', 'More options')
    }
}

function setupMoreSections(settings: HTMLElement): void {
    const sections = settings.querySelectorAll<HTMLElement>('.addon-set-more')
    for (const section of sections) {
        const toggle = section.querySelector<HTMLButtonElement>(':scope > .addon-set-more-toggle')
        if (toggle && !toggle.dataset.bound) {
            toggle.dataset.bound = '1'
            toggle.addEventListener('click', () => {
                section.classList.toggle('is-open')
                syncMoreSectionState(section)
            })
        }
        syncMoreSectionState(section)
    }
}

function applySearchFilter(rawQuery: string): void {
    const settings = document.getElementById('settings')
    if (!settings) return
    const query = rawQuery.trim().toLowerCase()
    const blocks = settings.querySelectorAll<HTMLElement>('[data-addon-tab]')
    const moreSections = settings.querySelectorAll<HTMLElement>('.addon-set-more')

    if (!query) {
        settings.classList.remove('addon-set-searching')
        for (const block of blocks) {
            block.classList.remove('addon-set-match')
            for (const row of block.querySelectorAll<HTMLElement>('.wrapper')) {
                row.classList.remove('addon-set-match')
            }
        }
        for (const more of moreSections) {
            more.classList.remove('addon-set-search-open')
            syncMoreSectionState(more)
        }
        if (emptyEl) emptyEl.hidden = true
        return
    }

    settings.classList.add('addon-set-searching')
    for (const more of moreSections) {
        more.classList.remove('addon-set-search-open')
    }
    let matchCount = 0

    for (const block of blocks) {
        if (block.id === 'settings-footer') {
            block.classList.remove('addon-set-match')
            continue
        }

        const isTitle = block.classList.contains('settings-title')
        const blockText = (block.textContent ?? '').toLowerCase()
        const rows = block.querySelectorAll<HTMLElement>('.wrapper')

        if (isTitle) {
            const nextParam = block.nextElementSibling as HTMLElement | null
            const titleMatched = blockText.includes(query)
            const nextMatched = Boolean(
                nextParam?.classList.contains('param') && nextParam.textContent?.toLowerCase().includes(query),
            )
            block.classList.toggle('addon-set-match', titleMatched || nextMatched)
            continue
        }

        if (rows.length === 0) {
            const matched = blockText.includes(query)
            block.classList.toggle('addon-set-match', matched)
            if (matched) matchCount++
            continue
        }

        let anyRowMatch = false
        for (const row of rows) {
            const matched = (row.textContent ?? '').toLowerCase().includes(query)
            row.classList.toggle('addon-set-match', matched)
            if (matched) {
                anyRowMatch = true
                matchCount++
                const more = row.closest<HTMLElement>('.addon-set-more')
                if (more) {
                    more.classList.add('addon-set-search-open')
                }
            }
        }

        const headingMatches = Boolean(
            block.previousElementSibling?.classList.contains('settings-title') &&
                block.previousElementSibling.textContent?.toLowerCase().includes(query),
        )
        if (!anyRowMatch && headingMatches) {
            const primaryRows = [...rows].filter((row) => !row.closest('.addon-set-more-body'))
            const targets = primaryRows.length > 0 ? primaryRows : [...rows]
            for (const row of targets) {
                row.classList.add('addon-set-match')
            }
            anyRowMatch = true
            matchCount++
        }

        block.classList.toggle('addon-set-match', anyRowMatch)
        if (anyRowMatch && block.dataset.addonTab === 'widgets') {
            document.dispatchEvent(new Event('addon-settings-widgets-open'))
        }
    }

    for (const more of moreSections) {
        syncMoreSectionState(more)
    }

    if (emptyEl) {
        emptyEl.hidden = matchCount > 0
    }
}

function injectLinkManagerShortcut(settings: HTMLElement): void {
    const linksTitle = settings.querySelector('#links_title')
    const linksParam = linksTitle?.nextElementSibling as HTMLElement | null
    if (!linksParam || linksParam.querySelector('.addon-set-link-mgr-row')) {
        return
    }

    const row = document.createElement('div')
    row.className = 'addon-set-link-mgr-row wrapper'
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'addon-set-link-mgr-btn'
    btn.addEventListener('click', () => {
        document.dispatchEvent(new CustomEvent('toggle-settings'))
        void import('./quick-add.ts').then((mod) => mod.openQuickAddDialog())
    })
    linkMgrBtnEl = btn
    row.appendChild(btn)

    const hr = document.createElement('hr')
    linksParam.prepend(row, hr)
}

function setupCollapsibleJson(settings: HTMLElement): void {
    const mgmt = settings.querySelector<HTMLElement>('#settings-management')
    const dataBox = settings.querySelector<HTMLTextAreaElement>('#settings-data')
    if (!mgmt || !dataBox || mgmt.querySelector('.addon-set-json-toggle')) {
        return
    }

    const toggle = document.createElement('button')
    toggle.type = 'button'
    toggle.className = 'addon-set-json-toggle'
    toggle.setAttribute('aria-expanded', 'false')

    const syncLabel = () => {
        const isOpen = mgmt.classList.contains('is-json-open')
        toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false')
        toggle.textContent = isOpen
            ? addonText('收起原始 JSON ▴', 'Hide raw JSON ▴')
            : addonText('查看 / 编辑原始 JSON ▾', 'View / edit raw JSON ▾')
    }
    jsonToggleBtnEl = toggle

    toggle.addEventListener('click', () => {
        const isOpen = mgmt.classList.toggle('is-json-open')
        if (isOpen) {
            document.dispatchEvent(new Event('addon-settings-json-open'))
        }
        syncLabel()
    })
    dataBox.addEventListener('focus', () => {
        if (!mgmt.classList.contains('is-json-open')) {
            mgmt.classList.add('is-json-open')
            syncLabel()
        }
        document.dispatchEvent(new Event('addon-settings-json-open'))
    })

    dataBox.before(toggle)
    syncLabel()
}

function attachRangeReadouts(settings: HTMLElement): void {
    const ranges = settings.querySelectorAll<HTMLInputElement>('input[type="range"]')
    for (const input of ranges) {
        if (SKIP_RANGE_VAL_IDS.has(input.id)) continue
        if (input.parentElement?.classList.contains('addon-set-range-wrap')) continue

        const wrap = document.createElement('span')
        wrap.className = 'addon-set-range-wrap'
        const valEl = document.createElement('span')
        valEl.className = 'addon-set-range-val'
        valEl.setAttribute('aria-hidden', 'true')

        const parent = input.parentNode
        if (!parent) continue
        parent.insertBefore(wrap, input)
        wrap.append(input, valEl)

        const update = () => {
            valEl.textContent = formatRangeValue(input)
        }
        input.addEventListener('input', update)
        input.addEventListener('change', update)
        rangeUpdaters.push(update)
        update()
    }
}

function syncLabels(): void {
    if (titleEl) titleEl.textContent = addonText('设置', 'Settings')
    if (closeBtnEl) closeBtnEl.setAttribute('aria-label', addonText('关闭设置', 'Close settings'))
    if (searchInputEl) {
        searchInputEl.placeholder = addonText('搜索设置项…', 'Search settings…')
        searchInputEl.setAttribute('aria-label', addonText('搜索设置项', 'Search settings'))
    }
    if (emptyEl) emptyEl.textContent = addonText('没有找到匹配的设置项', 'No matching settings')
    if (linkMgrBtnEl) {
        linkMgrBtnEl.textContent = addonText('打开链接管理器（推荐站 / 批量 / 编辑）→', 'Open Link Manager →')
    }
    const optBgAurora = document.getElementById('opt_bg-aurora')
    if (optBgAurora) {
        optBgAurora.textContent = addonText('动态流光', 'Aurora gradient')
    }
    const optBgFiles = document.getElementById('opt_bg-files')
    if (optBgFiles) {
        optBgFiles.textContent = addonText('本地图片 / 视频', 'Local images / videos')
    }
    const lblBgLocalFiles = document.getElementById('lbl_bg-local-files')
    if (lblBgLocalFiles) {
        lblBgLocalFiles.textContent = addonText(
            '我的文件（支持图片或 MP4/WebM 视频）',
            'My files (images or MP4/WebM videos)',
        )
    }
    const lblAuroraPreset = document.getElementById('lbl_aurora-preset')
    if (lblAuroraPreset) {
        lblAuroraPreset.textContent = addonText('流光预设', 'Aurora preset')
    }
    for (const preset of AURORA_PRESETS) {
        const opt = document.getElementById(`opt_aurora-${preset.id}`)
        if (opt) opt.textContent = addonText(preset.zh, preset.en)
    }
    const lblShowTitles = document.getElementById('lbl_showtitles')
    if (lblShowTitles) {
        lblShowTitles.textContent = addonText('显示标题', 'Show titles')
    }
    const optQuoteClassic = document.getElementById('opt_qtype-classic')
    if (optQuoteClassic) {
        optQuoteClassic.textContent = addonText('内置精选', 'Built-in')
    }
    const bgCreditsLabel = document.getElementById('lbl_background-credits')
    if (bgCreditsLabel) {
        bgCreditsLabel.textContent = addonText('显示壁纸作者信息', 'Show wallpaper credit')
    }
    const settingsIconLabel = document.getElementById('lbl_settings-icon')
    if (settingsIconLabel) {
        settingsIconLabel.textContent = addonText('显示设置图标', 'Show settings icon')
    }
    const settingsIconTip = document.getElementById('lbl_settings-icon-tip')
    if (settingsIconTip) {
        settingsIconTip.textContent = addonText(
            '关闭后，点击页面右下角空白处仍可打开设置。',
            'When turned off, clicking the bottom-right corner will still open settings.',
        )
    }
    const onlineEnhanceLabel = document.getElementById('lbl_online-enhance')
    if (onlineEnhanceLabel) {
        onlineEnhanceLabel.textContent = addonText('联网增强', 'Online enhancements')
    }
    const onlineWallpapersLabel = document.getElementById('lbl_online-enhance-wallpapers')
    if (onlineWallpapersLabel) {
        onlineWallpapersLabel.textContent = addonText(
            '• 在线壁纸：按早中晚夜四时段加载精选高清极简风景摄影（Wikimedia Commons 精选图库）并显示作者署名。',
            '• Online wallpapers: curated minimalist landscape photography (Wikimedia Commons Featured Pictures) matched to time of day, with photographer credits.',
        )
    }
    const onlineIconsLabel = document.getElementById('lbl_online-enhance-icons')
    if (onlineIconsLabel) {
        onlineIconsLabel.textContent = addonText(
            '• 在线图标：通过 DuckDuckGo 图标服务获取站点图标并本地缓存（会发送站点域名）。',
            '• Online icons: fetches site favicons via DuckDuckGo icon service (sends site domain, cached locally).',
        )
    }
    const fontSystemHint = document.getElementById('lbl_font-system-hint')
    if (fontSystemHint) {
        fontSystemHint.textContent = addonText(
            '可直接输入电脑已安装的字体名，或从列表中选择精选网页字体。',
            'You can type any installed system font name directly, or pick a curated web font from the list.',
        )
    }
    const notesEnableLabel = document.getElementById('lbl_notes-enable')
    if (notesEnableLabel) {
        notesEnableLabel.textContent = addonText('在右上角工具栏显示', 'Show in top-right toolbar')
    }
    const pmdrEnableLabel = document.getElementById('lbl_pomodoro-enable')
    if (pmdrEnableLabel) {
        pmdrEnableLabel.textContent = addonText('在右上角工具栏显示', 'Show in top-right toolbar')
    }
    const spotlightHint = document.getElementById('lbl_spotlight-hint')
    if (spotlightHint) {
        spotlightHint.textContent = addonText(
            'Spotlight 快捷方式：首页直接打字、按 / 或 Ctrl+K 呼出；Alt+Q 打开纯壁纸新标签页。',
            'Spotlight shortcuts: type anywhere, press / or Ctrl+K to open; Alt+Q opens a clean wallpaper tab.',
        )
    }
    const resetFrecencyLabel = document.getElementById('lbl_reset-frecency')
    if (resetFrecencyLabel) {
        resetFrecencyLabel.textContent = addonText('重置搜索排序记录', 'Reset search ranking')
    }
    const resetFrecencyBtn = document.getElementById('b_reset-frecency')
    if (resetFrecencyBtn) {
        resetFrecencyBtn.textContent = addonText('重置', 'Reset')
    }
    for (const def of TAB_DEFS) {
        const btn = tabButtons.get(def.id)
        if (btn) btn.textContent = addonText(def.zh, def.en)
    }
    if (jsonToggleBtnEl) {
        const isOpen = Boolean(document.getElementById('settings-management')?.classList.contains('is-json-open'))
        jsonToggleBtnEl.textContent = isOpen
            ? addonText('收起原始 JSON ▴', 'Hide raw JSON ▴')
            : addonText('查看 / 编辑原始 JSON ▾', 'View / edit raw JSON ▾')
    }
    const settings = document.getElementById('settings')
    if (settings) {
        for (const section of settings.querySelectorAll<HTMLElement>('.addon-set-more')) {
            syncMoreSectionState(section)
        }
    }
    requestAnimationFrame(() => placeTabCapsule(false))
}

function mountSettingsChrome(): void {
    if (mounted) return
    const settings = document.getElementById('settings')
    if (!settings) return
    mounted = true

    headerEl = document.createElement('div')
    headerEl.className = 'addon-set-header'

    const topbar = document.createElement('div')
    topbar.className = 'addon-set-topbar'
    titleEl = document.createElement('h2')
    closeBtnEl = document.createElement('button')
    closeBtnEl.type = 'button'
    closeBtnEl.className = 'addon-set-close'
    closeBtnEl.textContent = '✕'
    closeBtnEl.addEventListener('click', () => {
        document.dispatchEvent(new CustomEvent('toggle-settings'))
    })
    topbar.append(titleEl, closeBtnEl)

    tabsEl = document.createElement('div')
    tabsEl.className = 'addon-set-tabs'
    tabsEl.setAttribute('role', 'tablist')
    tabCapsuleEl = document.createElement('span')
    tabCapsuleEl.className = 'addon-set-tab-capsule'
    tabCapsuleEl.setAttribute('aria-hidden', 'true')
    tabsEl.appendChild(tabCapsuleEl)

    for (const def of TAB_DEFS) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'addon-set-tab'
        btn.setAttribute('role', 'tab')
        btn.dataset.tab = def.id
        btn.addEventListener('click', () => setActiveTab(def.id, true))
        tabButtons.set(def.id, btn)
        tabsEl.appendChild(btn)
    }

    const searchWrap = document.createElement('div')
    searchWrap.className = 'addon-set-search-wrap'
    searchInputEl = document.createElement('input')
    searchInputEl.id = 'addon-set-search'
    searchInputEl.type = 'search'
    searchInputEl.autocomplete = 'off'
    searchInputEl.spellcheck = false
    searchInputEl.addEventListener('input', () => {
        applySearchFilter(searchInputEl?.value ?? '')
    })
    searchInputEl.addEventListener('keydown', (event: KeyboardEvent) => {
        if (isImeEvent(event)) return
        if (event.key === 'Escape' && searchInputEl?.value) {
            event.preventDefault()
            event.stopPropagation()
            searchInputEl.value = ''
            applySearchFilter('')
        }
    })
    searchWrap.appendChild(searchInputEl)

    headerEl.append(topbar, tabsEl, searchWrap)

    if (typeof ResizeObserver !== 'undefined') {
        const ro = new ResizeObserver(() => placeTabCapsule(false))
        ro.observe(tabsEl)
    }

    emptyEl = document.createElement('p')
    emptyEl.className = 'addon-set-empty'
    emptyEl.hidden = true

    const dragZone = settings.querySelector('#mobile-drag-zone')
    if (dragZone) {
        dragZone.after(headerEl)
    } else {
        settings.prepend(headerEl)
    }
    headerEl.after(emptyEl)

    tagSettingsSections(settings)
    injectLinkManagerShortcut(settings)
    setupCollapsibleJson(settings)
    setupMoreSections(settings)
    setActiveTab('general', false)
    syncLabels()

    // Wait briefly so settings.ts populates initial input values before reading range text
    globalThis.setTimeout(() => {
        attachRangeReadouts(settings)
        for (const fn of rangeUpdaters) fn()
        placeTabCapsule(false)
    }, 80)

    new MutationObserver(() => {
        if (settings.classList.contains('shown') && !tabCapsuleEl?.classList.contains('is-ready')) {
            requestAnimationFrame(() => placeTabCapsule(false))
        }
    }).observe(settings, { attributes: true, attributeFilter: ['class'] })

    document.addEventListener('toggle-settings', (event: Event) => {
        const scrollTo = (event as CustomEvent<{ scrollTo?: string }>).detail?.scrollTo
        if (!scrollTo) return
        const target = settings.querySelector<HTMLElement>(scrollTo)
        const host = target?.closest<HTMLElement>('[data-addon-tab]')
        const tab = host?.dataset.addonTab as SettingsTabId | undefined
        if (tab && tabButtons.has(tab)) {
            setActiveTab(tab, false)
        }
    }, true)

    document.addEventListener('addon-lang-changed', () => {
        syncLabels()
    })

    globalThis.addEventListener('resize', () => {
        if (settings.classList.contains('shown')) {
            placeTabCapsule(false)
        }
    })
}

document.addEventListener('settings', mountSettingsChrome, { once: true })

queueMicrotask(() => {
    const settings = document.getElementById('settings')
    if (settings && !settings.classList.contains('hidden')) {
        mountSettingsChrome()
    }
})
