import { matchesWithPinyin } from './pinyin.ts'
import {
    getTeleportPermissionState,
    listRecentOpenTabs,
    requestTeleportPermissions,
    searchBrowserTeleport,
    type TeleportResultItem,
    teleportToTab,
} from './teleport.ts'
import { backgroundUpdate } from '../features/backgrounds/index.ts'
import { darkmode } from '../features/others.ts'
import { isElem, isLink } from '../features/links/helpers.ts'
import { storage } from '../storage.ts'
import type { LinkElem } from '../../types/shared.ts'

interface AtEngine {
    bang: string
    name: string
    template: string
}

const AT_ENGINES: readonly AtEngine[] = [
    { bang: 'g', name: 'Google', template: 'https://www.google.com/search?q=%s' },
    { bang: 'gh', name: 'GitHub', template: 'https://github.com/search?q=%s' },
    { bang: 'b', name: '哔哩哔哩', template: 'https://search.bilibili.com/all?keyword=%s' },
    { bang: 'mdn', name: 'MDN', template: 'https://developer.mozilla.org/zh-CN/search?q=%s' },
    { bang: 'yt', name: 'YouTube', template: 'https://www.youtube.com/results?search_query=%s' },
    { bang: 'ddg', name: 'DuckDuckGo', template: 'https://duckduckgo.com/?q=%s' },
]

interface SpotlightRow {
    id: string
    title: string
    subtitle: string
    tag: string
    score: number
    action: (newTab: boolean) => void | Promise<void>
}

// Zero-eval recursive-descent safe arithmetic evaluator
export function evaluateSafeMath(raw: string): string | null {
    const cleaned = raw.trim().replaceAll('×', '*').replaceAll('÷', '/').replaceAll('，', '')
    if (!cleaned || !/^[0-9+\-*/%^().\s]+$/.test(cleaned)) return null
    if (!/[+\-*/%^]/.test(cleaned)) return null

    let pos = 0
    const peek = (): string => cleaned[pos] ?? ''
    const skipWs = (): void => {
        while (pos < cleaned.length && /\s/.test(cleaned[pos])) pos++
    }

    const parseNumber = (): number => {
        skipWs()
        const start = pos
        let dotSeen = false
        while (pos < cleaned.length) {
            const ch = cleaned[pos]
            if (ch === '.' && !dotSeen) {
                dotSeen = true
                pos++
            } else if (ch >= '0' && ch <= '9') {
                pos++
            } else {
                break
            }
        }
        if (start === pos) throw new Error('Expected number')
        return Number(cleaned.slice(start, pos))
    }

    const parseFactor = (): number => {
        skipWs()
        if (peek() === '+') {
            pos++
            return parseFactor()
        }
        if (peek() === '-') {
            pos++
            return -parseFactor()
        }
        if (peek() === '(') {
            pos++
            const val = parseExpr()
            skipWs()
            if (peek() !== ')') throw new Error('Missing )')
            pos++
            return val
        }
        return parseNumber()
    }

    const parsePower = (): number => {
        const left = parseFactor()
        skipWs()
        if (peek() === '^') {
            pos++
            return Math.pow(left, parsePower())
        }
        return left
    }

    const parseTerm = (): number => {
        let left = parsePower()
        while (true) {
            skipWs()
            const op = peek()
            if (op === '*' || op === '/' || op === '%') {
                pos++
                const right = parsePower()
                if (op === '*') left *= right
                else if (op === '/') left = right === 0 ? NaN : left / right
                else left = right === 0 ? NaN : left % right
            } else {
                break
            }
        }
        return left
    }

    const parseExpr = (): number => {
        let left = parseTerm()
        while (true) {
            skipWs()
            const op = peek()
            if (op === '+' || op === '-') {
                pos++
                const right = parseTerm()
                left = op === '+' ? left + right : left - right
            } else {
                break
            }
        }
        return left
    }

    try {
        const result = parseExpr()
        skipWs()
        if (pos !== cleaned.length || !Number.isFinite(result)) return null
        const rounded = Math.round(result * 1e10) / 1e10
        return String(rounded)
    } catch {
        return null
    }
}

let panelEl: HTMLDivElement | null = null
let inputEl: HTMLInputElement | null = null
let badgeEl: HTMLSpanElement | null = null
let listEl: HTMLDivElement | null = null
let tpBannerEl: HTMLDivElement | null = null
let toastTimer: ReturnType<typeof setTimeout> | undefined

let open = false
let activeRows: SpotlightRow[] = []
let activeIndex = 0
let cachedLinks: LinkElem[] = []
let cachedGroups: string[] = []
let recentTabs: TeleportResultItem[] = []
let teleportTabs: TeleportResultItem[] = []
let teleportBookmarks: TeleportResultItem[] = []
let tpSeq = 0
let tpTimer: ReturnType<typeof setTimeout> | undefined

export function showAddonToast(text: string): void {
    let el = document.getElementById('addon-toast')
    if (!el) {
        el = document.createElement('div')
        el.id = 'addon-toast'
        el.setAttribute('role', 'status')
        el.setAttribute('aria-live', 'polite')
        document.body.appendChild(el)
    }
    el.textContent = text
    el.classList.add('is-visible')
    if (toastTimer !== undefined) {
        globalThis.clearTimeout(toastTimer)
    }
    toastTimer = globalThis.setTimeout(() => {
        el?.classList.remove('is-visible')
    }, 2000)
}

export function isSpotlightOpen(): boolean {
    return open
}

function isImeEvent(event: KeyboardEvent): boolean {
    return Boolean(event.isComposing || event.keyCode === 229)
}

function navigateUrl(url: string, newTab: boolean): void {
    if (!url.startsWith('https://') && !url.startsWith('http://')) return
    if (newTab) {
        globalThis.open(url, '_blank', 'noopener,noreferrer')
    } else {
        globalThis.location.href = url
    }
}

function dispatchRainMode(mode: 'off' | 'window' | 'weather'): void {
    document.dispatchEvent(new CustomEvent('addon-soundscape-command', { detail: { type: 'rain', value: mode } }))
    const label = mode === 'off' ? '已关闭雨窗' : mode === 'window' ? '已开启雨窗' : '已切换雨窗跟随天气'
    showAddonToast(label)
}

function buildLandingRows(): SpotlightRow[] {
    const rows: SpotlightRow[] = [
        {
            id: 'quick-focus',
            title: '开启全屏番茄钟专注',
            subtitle: '自动退隐控制栏 · 可联动专注伴音',
            tag: '专注',
            score: 1000,
            action: () => {
                closeSpotlight()
                document.dispatchEvent(new CustomEvent('addon-focus-command', { detail: { minutes: 25, start: true } }))
            },
        },
        {
            id: 'quick-rain-window',
            title: '切换折射雨窗',
            subtitle: 'WebGL2 玻璃雨滴，跨域壁纸自动回落细雨',
            tag: '雨窗',
            score: 960,
            action: () => {
                closeSpotlight()
                dispatchRainMode('window')
            },
        },
        {
            id: 'quick-group-collapse',
            title: '折叠 / 展开链接分组',
            subtitle: '保持时钟与分组栏零挤压',
            tag: '分组',
            score: 930,
            action: () => {
                closeSpotlight()
                document.dispatchEvent(
                    new CustomEvent('addon-group-command', { detail: { action: 'toggle-collapse' } }),
                )
            },
        },
        {
            id: 'quick-mute',
            title: '静音所有环境音',
            subtitle: '300ms 平滑淡出并挂起音频上下文',
            tag: '静音',
            score: 900,
            action: () => {
                closeSpotlight()
                document.dispatchEvent(new CustomEvent('addon-soundscape-command', { detail: { type: 'mute' } }))
                showAddonToast('环境音已静音')
            },
        },
        {
            id: 'quick-nextbg',
            title: '切换下一张壁纸',
            subtitle: '刷新背景并触发 OKLCH 亮度护眼',
            tag: '壁纸',
            score: 860,
            action: () => {
                closeSpotlight()
                void backgroundUpdate({ refresh: new Event('click') })
                showAddonToast('正在切换背景壁纸')
            },
        },
        {
            id: 'quick-notes',
            title: '打开 / 隐藏悬浮笔记',
            subtitle: '快捷键 Alt+Shift+N',
            tag: '笔记',
            score: 820,
            action: () => {
                closeSpotlight()
                document.dispatchEvent(new Event('addon-notes-command'))
            },
        },
        {
            id: 'quick-settings',
            title: '打开偏好设置',
            subtitle: '展开 Bonjourr 右侧实时预览抽屉',
            tag: '设置',
            score: 790,
            action: () => {
                closeSpotlight()
                document.dispatchEvent(new CustomEvent('toggle-settings'))
            },
        },
    ]

    for (const tab of recentTabs) {
        rows.push({
            id: `recent-${tab.id}`,
            title: tab.title,
            subtitle: tab.subtitle,
            tag: '标签页',
            score: tab.score,
            action: async () => {
                closeSpotlight()
                if (tab.tabId !== undefined) {
                    await teleportToTab(tab.tabId, tab.windowId)
                }
            },
        })
    }

    return rows
}

function buildCommandRows(rawQuery: string): SpotlightRow[] {
    const text = rawQuery.replace(/^>/, '').trim()
    const lower = text.toLowerCase()
    const rows: SpotlightRow[] = []

    // > focus [minutes]
    const focusMatch = lower.match(/^focus(?:\s+(\d{1,3}))?$/)
    if (focusMatch || 'focus'.includes(lower) || '专注'.includes(lower) || '番茄'.includes(lower) || !lower) {
        const mins = focusMatch?.[1] ? Math.max(1, Math.min(180, Number(focusMatch[1]))) : 25
        rows.push({
            id: `cmd-focus-${mins}`,
            title: `开启 ${mins} 分钟全屏番茄钟`,
            subtitle: '自动退隐控制栏，若已开启专注伴音将平滑淡入',
            tag: '专注',
            score: focusMatch ? 1000 : 900,
            action: () => {
                closeSpotlight()
                document.dispatchEvent(
                    new CustomEvent('addon-focus-command', { detail: { minutes: mins, start: true } }),
                )
                showAddonToast(`已开启 ${mins} 分钟专注`)
            },
        })
    }

    // > rain [off|window|weather]
    const rainMatch = lower.match(/^rain(?:\s+(off|window|weather))?$/)
    if (rainMatch || 'rain'.includes(lower) || '雨窗'.includes(lower) || '天气'.includes(lower) || !lower) {
        const requested = rainMatch?.[1] as 'off' | 'window' | 'weather' | undefined
        const variants: Array<{ mode: 'off' | 'window' | 'weather'; title: string; sub: string; score: number }> =
            requested
                ? [{ mode: requested, title: `雨窗模式：${requested}`, sub: '切换折射雨窗与天气联动', score: 990 }]
                : [
                    { mode: 'window', title: '开启折射雨窗', sub: '> rain window', score: 870 },
                    { mode: 'weather', title: '雨窗跟随天气', sub: '> rain weather', score: 865 },
                    { mode: 'off', title: '关闭雨窗', sub: '> rain off', score: 860 },
                ]
        for (const v of variants) {
            rows.push({
                id: `cmd-rain-${v.mode}`,
                title: v.title,
                subtitle: v.sub,
                tag: '雨窗',
                score: v.score,
                action: () => {
                    closeSpotlight()
                    dispatchRainMode(v.mode)
                },
            })
        }
    }

    // > group [name]
    const groupMatch = text.match(/^group(?:\s+(.+))?$/i)
    if (groupMatch || 'group'.includes(lower) || '分组'.includes(lower) || !lower) {
        const queryName = groupMatch?.[1]?.trim() ?? ''
        if (!queryName) {
            rows.push({
                id: 'cmd-group-collapse',
                title: '折叠 / 展开链接分组',
                subtitle: '> group · 零挤压隐藏当前组链接',
                tag: '分组',
                score: 880,
                action: () => {
                    closeSpotlight()
                    document.dispatchEvent(
                        new CustomEvent('addon-group-command', { detail: { action: 'toggle-collapse' } }),
                    )
                },
            })
        }
        for (const name of cachedGroups) {
            const hit = queryName ? matchesWithPinyin(name, queryName) : { matched: true, score: 840 }
            if (hit.matched) {
                rows.push({
                    id: `cmd-group-${name}`,
                    title: `切换分组：${name}`,
                    subtitle: '滑动胶囊切换，不挤压时钟与天气',
                    tag: '分组',
                    score: queryName ? hit.score + 200 : 835,
                    action: () => {
                        closeSpotlight()
                        document.dispatchEvent(
                            new CustomEvent('addon-group-command', { detail: { action: 'select', name } }),
                        )
                    },
                })
            }
        }
    }

    const staticCmds: Array<{
        id: string
        title: string
        subtitle: string
        tag: string
        kw: string
        run: () => void
    }> = [
        {
            id: 'cmd-mute',
            title: '静音所有环境音',
            subtitle: '> mute · 淡出并挂起 AudioContext',
            tag: '静音',
            kw: 'mute 静音 声音 关闭',
            run: () => {
                closeSpotlight()
                document.dispatchEvent(new CustomEvent('addon-soundscape-command', { detail: { type: 'mute' } }))
                showAddonToast('环境音已静音')
            },
        },
        {
            id: 'cmd-soundscape',
            title: '打开声场混音面板',
            subtitle: '预设音景、雨窗模式与专注伴音',
            tag: '声场',
            kw: 'sound soundscape audio mixer 声场 混音 音景',
            run: () => {
                closeSpotlight()
                document.dispatchEvent(new CustomEvent('addon-soundscape-command', { detail: { type: 'toggle' } }))
            },
        },
        {
            id: 'cmd-notes',
            title: '打开 / 隐藏悬浮笔记',
            subtitle: 'Alt+Shift+N',
            tag: '笔记',
            kw: 'notes memo 笔记',
            run: () => {
                closeSpotlight()
                document.dispatchEvent(new Event('addon-notes-command'))
            },
        },
        {
            id: 'cmd-nextbg',
            title: '切换下一张壁纸',
            subtitle: '> nextbg · 刷新背景与 OKLCH 护眼',
            tag: '壁纸',
            kw: 'nextbg background wallpaper 壁纸 切换',
            run: () => {
                closeSpotlight()
                void backgroundUpdate({ refresh: new Event('click') })
                showAddonToast('正在切换背景壁纸')
            },
        },
        {
            id: 'cmd-settings',
            title: '打开偏好设置',
            subtitle: '> settings',
            tag: '设置',
            kw: 'settings config pref 设置',
            run: () => {
                closeSpotlight()
                document.dispatchEvent(new CustomEvent('toggle-settings'))
            },
        },
        {
            id: 'cmd-dark',
            title: '切换深色模式',
            subtitle: '> dark',
            tag: '主题',
            kw: 'dark theme 深色 暗色',
            run: () => {
                closeSpotlight()
                darkmode('enable')
                void storage.sync.set({ dark: 'enable' })
            },
        },
        {
            id: 'cmd-light',
            title: '切换浅色模式',
            subtitle: '> light',
            tag: '主题',
            kw: 'light theme 浅色 亮色',
            run: () => {
                closeSpotlight()
                darkmode('disable')
                void storage.sync.set({ dark: 'disable' })
            },
        },
        {
            id: 'cmd-system',
            title: '外观跟随系统',
            subtitle: '> system',
            tag: '主题',
            kw: 'system auto 系统 自动',
            run: () => {
                closeSpotlight()
                darkmode('system')
                void storage.sync.set({ dark: 'system' })
            },
        },
    ]

    for (const cmd of staticCmds) {
        if (!lower || cmd.kw.includes(lower) || cmd.title.toLowerCase().includes(lower)) {
            rows.push({
                id: cmd.id,
                title: cmd.title,
                subtitle: cmd.subtitle,
                tag: cmd.tag,
                score: lower && cmd.id === `cmd-${lower}` ? 995 : 780,
                action: cmd.run,
            })
        }
    }

    return rows.sort((a, b) => b.score - a.score).slice(0, 12)
}

function buildRows(rawQuery: string): { badge: string; rows: SpotlightRow[] } {
    const trimmed = rawQuery.trim()
    if (!trimmed) {
        return { badge: '', rows: buildLandingRows() }
    }

    if (trimmed.startsWith('>')) {
        return { badge: '命令', rows: buildCommandRows(trimmed) }
    }

    const atMatch = trimmed.match(/^@([a-z]+)\s*(.*)$/i)
    if (atMatch) {
        const bang = atMatch[1].toLowerCase()
        const engine = AT_ENGINES.find((e) => e.bang === bang)
        if (engine) {
            const term = atMatch[2].trim()
            const targetUrl = term
                ? engine.template.replace('%s', encodeURIComponent(term))
                : engine.template.replace(/search.*|results.*/, '')
            return {
                badge: engine.name,
                rows: [
                    {
                        id: `at-${engine.bang}`,
                        title: term ? `在 ${engine.name} 搜索 “${term}”` : `打开 ${engine.name}`,
                        subtitle: targetUrl,
                        tag: `@${engine.bang}`,
                        score: 1000,
                        action: (newTab) => {
                            closeSpotlight()
                            navigateUrl(targetUrl, newTab)
                        },
                    },
                ],
            }
        }
    }

    const rows: SpotlightRow[] = []

    const mathVal = evaluateSafeMath(trimmed)
    if (mathVal !== null) {
        rows.push({
            id: 'math-result',
            title: `= ${mathVal}`,
            subtitle: '回车复制计算结果到剪贴板',
            tag: '计算',
            score: 999,
            action: async () => {
                closeSpotlight()
                try {
                    await navigator.clipboard.writeText(mathVal)
                } catch {
                    // Clipboard may be restricted in headless contexts
                }
                showAddonToast(`已复制结果：${mathVal}`)
            },
        })
    }

    for (const tab of teleportTabs) {
        rows.push({
            id: tab.id,
            title: tab.title,
            subtitle: tab.subtitle,
            tag: '标签页',
            score: tab.score,
            action: async () => {
                closeSpotlight()
                if (tab.tabId !== undefined) {
                    await teleportToTab(tab.tabId, tab.windowId)
                }
            },
        })
    }

    for (const bm of teleportBookmarks) {
        rows.push({
            id: bm.id,
            title: bm.title,
            subtitle: bm.subtitle,
            tag: '书签',
            score: bm.score,
            action: (newTab) => {
                closeSpotlight()
                navigateUrl(bm.url, newTab)
            },
        })
    }

    for (const link of cachedLinks) {
        const titleHit = matchesWithPinyin(link.title || '', trimmed)
        const urlHit = matchesWithPinyin(link.url, trimmed)
        if (titleHit.matched || urlHit.matched) {
            rows.push({
                id: `link-${link._id}`,
                title: link.title || link.url,
                subtitle: link.url,
                tag: '链接',
                score: Math.max(titleHit.score, urlHit.score - 20),
                action: (newTab) => {
                    closeSpotlight()
                    navigateUrl(link.url, newTab)
                },
            })
        }
    }

    if (/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(trimmed)) {
        const url = trimmed.startsWith('http') ? trimmed : `https://${trimmed}`
        rows.push({
            id: 'direct-url',
            title: `访问 ${url}`,
            subtitle: '直接打开网址',
            tag: '直达',
            score: 520,
            action: (newTab) => {
                closeSpotlight()
                navigateUrl(url, newTab)
            },
        })
    }

    rows.push({
        id: 'fallback-search',
        title: `在 Google 搜索 “${trimmed}”`,
        subtitle: '使用默认搜索引擎查找',
        tag: '搜索',
        score: 100,
        action: (newTab) => {
            closeSpotlight()
            navigateUrl(`https://www.google.com/search?q=${encodeURIComponent(trimmed)}`, newTab)
        },
    })

    return {
        badge: '',
        rows: rows.sort((a, b) => b.score - a.score).slice(0, 12),
    }
}

function renderList(): void {
    if (!inputEl || !badgeEl || !listEl) return
    const { badge, rows } = buildRows(inputEl.value)
    activeRows = rows
    if (activeIndex >= activeRows.length) activeIndex = 0

    if (badge) {
        badgeEl.textContent = badge
        badgeEl.classList.remove('hidden')
    } else {
        badgeEl.textContent = ''
        badgeEl.classList.add('hidden')
    }

    listEl.innerHTML = ''
    for (let i = 0; i < activeRows.length; i++) {
        const row = activeRows[i]
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'addon-spot-item' + (i === activeIndex ? ' active' : '')
        btn.setAttribute('role', 'option')
        btn.setAttribute('aria-selected', i === activeIndex ? 'true' : 'false')

        const left = document.createElement('span')
        left.className = 'addon-spot-item-left'
        const title = document.createElement('span')
        title.className = 'addon-spot-item-title'
        title.textContent = row.title
        const sub = document.createElement('span')
        sub.className = 'addon-spot-item-sub'
        sub.textContent = row.subtitle
        left.append(title, sub)

        const tag = document.createElement('span')
        tag.className = 'addon-spot-item-tag'
        tag.textContent = row.tag

        btn.append(left, tag)
        btn.addEventListener('mouseenter', () => {
            activeIndex = i
            updateActiveHighlight()
        })
        btn.addEventListener('click', (event) => {
            void row.action(event.ctrlKey || event.metaKey || event.shiftKey)
        })
        listEl.appendChild(btn)
    }
}

function updateActiveHighlight(): void {
    if (!listEl) return
    const items = listEl.querySelectorAll<HTMLButtonElement>('.addon-spot-item')
    items.forEach((el, idx) => {
        const isActive = idx === activeIndex
        el.classList.toggle('active', isActive)
        el.setAttribute('aria-selected', isActive ? 'true' : 'false')
        if (isActive) el.scrollIntoView({ block: 'nearest' })
    })
}

function scheduleTeleportSearch(query: string): void {
    const seq = ++tpSeq
    if (tpTimer !== undefined) {
        globalThis.clearTimeout(tpTimer)
    }
    const trimmed = query.trim()
    if (!trimmed || trimmed.startsWith('>') || trimmed.startsWith('@')) {
        teleportTabs = []
        teleportBookmarks = []
        return
    }
    tpTimer = globalThis.setTimeout(() => {
        void searchBrowserTeleport(trimmed).then((res) => {
            if (seq !== tpSeq) return
            teleportTabs = res.tabs
            teleportBookmarks = res.bookmarks
            updateTeleportBanner(res.perm.supported && !res.perm.allGranted)
            renderList()
        })
    }, 60)
}

function updateTeleportBanner(show: boolean): void {
    tpBannerEl?.classList.toggle('hidden', !show)
}

function ensureDom(): void {
    if (panelEl) return

    panelEl = document.createElement('div')
    panelEl.id = 'addon-spotlight'
    panelEl.setAttribute('role', 'dialog')
    panelEl.setAttribute('aria-modal', 'true')
    panelEl.setAttribute('aria-label', 'Spotlight 命令中枢')

    const head = document.createElement('div')
    head.className = 'addon-spot-head'

    const icon = document.createElement('span')
    icon.className = 'addon-spot-icon'
    icon.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.6" cy="10.6" r="5.4" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M14.8 14.8 19.2 19.2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>'

    badgeEl = document.createElement('span')
    badgeEl.className = 'addon-spot-badge hidden'

    inputEl = document.createElement('input')
    inputEl.id = 'addon-spotlight-input'
    inputEl.type = 'text'
    inputEl.autocomplete = 'off'
    inputEl.spellcheck = false
    inputEl.placeholder = '搜链接、拼音、标签页，输入 @gh/@b 定向搜索，或 > 命令'
    inputEl.setAttribute('aria-label', 'Spotlight 输入')

    const hint = document.createElement('span')
    hint.className = 'addon-spot-hint'
    hint.textContent = 'ESC'

    head.append(icon, badgeEl, inputEl, hint)

    tpBannerEl = document.createElement('div')
    tpBannerEl.className = 'addon-spot-banner hidden'
    const tpText = document.createElement('span')
    tpText.textContent = '按需授权后可瞬移已打开标签页与书签'
    const tpBtn = document.createElement('button')
    tpBtn.type = 'button'
    tpBtn.textContent = '授权开启'
    tpBtn.addEventListener('click', () => {
        void requestTeleportPermissions().then((perm) => {
            updateTeleportBanner(perm.supported && !perm.allGranted)
            if (perm.tabs || perm.bookmarks) {
                showAddonToast('已开启标签页与书签瞬移')
                if (inputEl) scheduleTeleportSearch(inputEl.value)
            }
            inputEl?.focus()
        })
    })
    tpBannerEl.append(tpText, tpBtn)

    listEl = document.createElement('div')
    listEl.id = 'addon-spotlight-list'
    listEl.setAttribute('role', 'listbox')

    const footer = document.createElement('div')
    footer.className = 'addon-spot-footer'
    const chips: Array<{ label: string; fill: string }> = [
        { label: '> 命令', fill: '> ' },
        { label: '@gh GitHub', fill: '@gh ' },
        { label: '@b B站', fill: '@b ' },
        { label: '@g Google', fill: '@g ' },
        { label: '@mdn MDN', fill: '@mdn ' },
        { label: '128*64 算术', fill: '128*64' },
    ]
    for (const chip of chips) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'addon-spot-chip'
        btn.textContent = chip.label
        btn.addEventListener('click', () => {
            if (!inputEl) return
            inputEl.value = chip.fill
            activeIndex = 0
            renderList()
            inputEl.focus()
            const len = inputEl.value.length
            inputEl.setSelectionRange(len, len)
        })
        footer.appendChild(btn)
    }

    panelEl.append(head, tpBannerEl, listEl, footer)
    document.body.appendChild(panelEl)

    inputEl.addEventListener('input', () => {
        activeIndex = 0
        renderList()
        if (inputEl) scheduleTeleportSearch(inputEl.value)
    })

    inputEl.addEventListener('keydown', (event: KeyboardEvent) => {
        if (isImeEvent(event)) return
        if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            closeSpotlight()
            return
        }
        if (event.key === 'ArrowDown' && activeRows.length > 0) {
            event.preventDefault()
            activeIndex = (activeIndex + 1) % activeRows.length
            updateActiveHighlight()
            return
        }
        if (event.key === 'ArrowUp' && activeRows.length > 0) {
            event.preventDefault()
            activeIndex = (activeIndex - 1 + activeRows.length) % activeRows.length
            updateActiveHighlight()
            return
        }
        if (event.key === 'Enter' && activeRows[activeIndex]) {
            event.preventDefault()
            void activeRows[activeIndex].action(event.ctrlKey || event.metaKey || event.shiftKey)
        }
    })
}

export function openSpotlight(initialQuery = ''): void {
    ensureDom()
    if (!panelEl || !inputEl) return

    open = true
    document.body.classList.add('addon-search-open')
    document.getElementById('addon-search-toggle')?.classList.add('is-active')
    panelEl.classList.add('is-open')
    inputEl.value = initialQuery
    activeIndex = 0
    teleportTabs = []
    teleportBookmarks = []
    renderList()

    void storage.sync.get().then((sync) => {
        cachedLinks = Object.values(sync).filter((val): val is LinkElem => isLink(val) && isElem(val))
        cachedGroups = Array.isArray(sync.linkgroups?.groups) ? sync.linkgroups.groups : []
        renderList()
    })

    void getTeleportPermissionState().then((perm) => {
        updateTeleportBanner(perm.supported && !perm.allGranted)
        if (perm.tabs) {
            void listRecentOpenTabs(4).then((tabs) => {
                recentTabs = tabs
                if (inputEl && !inputEl.value.trim()) renderList()
            })
        } else {
            recentTabs = []
        }
    })

    requestAnimationFrame(() => {
        inputEl?.focus()
        const len = inputEl?.value.length ?? 0
        inputEl?.setSelectionRange(len, len)
    })
}

export function closeSpotlight(): void {
    if (!open) return
    open = false
    panelEl?.classList.remove('is-open')
    document.body.classList.remove('addon-search-open')
    document.getElementById('addon-search-toggle')?.classList.remove('is-active')
    document.dispatchEvent(new Event('addon-spotlight-closed'))
    inputEl?.blur()
    if (tpTimer !== undefined) {
        globalThis.clearTimeout(tpTimer)
        tpTimer = undefined
    }
    tpSeq++
}
