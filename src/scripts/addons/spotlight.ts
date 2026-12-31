import { matchesWithPinyin } from './pinyin.ts'
import {
    getTeleportPermissionState,
    listAllBookmarks,
    listRecentOpenTabs,
    requestTeleportPermissions,
    searchBrowserTeleport,
    type TeleportResultItem,
    teleportToTab,
} from './teleport.ts'
import { computeFrecencyBoost, type FrecencyEntry, readAddonConfig, recordLinkFrecency } from './addon-store.ts'
import { showAddonToast } from './addon-toast.ts'
import { SOUNDSCAPE_PRESETS, type SoundscapePreset } from './soundscape-presets.ts'
import { inferTitleFromUrl, normalizeLinkUrl, openQuickAddDialog, parseSingleLinkLine } from './quick-add.ts'
import { matchBuiltinSiteSearch, resolveSiteSearchTemplate, scoreUrlMatch } from './site-match.ts'
import { quickLinks } from '../features/links/index.ts'
import { backgroundUpdate } from '../features/backgrounds/index.ts'
import { darkmode } from '../features/others.ts'
import { isElem, isLink } from '../features/links/helpers.ts'
import { EXTENSION, IS_MOBILE, PLATFORM } from '../defaults.ts'
import { storage } from '../storage.ts'
import type { LinkElem, SearchEngines } from '../../types/shared.ts'
import type { Searchbar } from '../../types/sync.ts'

export { resolveSiteSearchTemplate, showAddonToast }

export function matchLinkWithAliases(
    link: { title?: string; url: string },
    query: string,
): { matched: boolean; score: number } {
    return scoreUrlMatch(link.title || '', link.url, query)
}

export interface SiteSearchCandidate {
    _id?: string
    id?: string
    title?: string
    url: string
    isQuickLink?: boolean
}

export interface SiteSearchHit {
    link: SiteSearchCandidate
    label: string
    searchTerm: string
    targetUrl: string
    score: number
}

export function matchSiteSearchFromLinks(
    trimmed: string,
    links: readonly SiteSearchCandidate[],
    frecency: Record<string, FrecencyEntry> = {},
): SiteSearchHit[] {
    const match = trimmed.match(/^(\S+)\s+(.+)$/)
    if (!match) {
        return []
    }
    const siteQuery = match[1].trim()
    const searchTerm = match[2].trim()
    if (!siteQuery || !searchTerm) {
        return []
    }

    const encoded = encodeURIComponent(searchTerm)
    const seenTemplates = new Set<string>()
    const candidates: SiteSearchHit[] = []

    for (const link of links) {
        const template = resolveSiteSearchTemplate(link.url)
        if (!template) {
            continue
        }
        const hit = matchLinkWithAliases(link, siteQuery)
        if (!hit.matched) {
            continue
        }
        const label = link.title?.trim() || inferTitleFromUrl(link.url)
        const quickBonus = link.isQuickLink ? 10 : 0
        const score = hit.score + quickBonus + computeFrecencyBoost(frecency[link.url])
        candidates.push({
            link,
            label,
            searchTerm,
            targetUrl: template.replace('%s', encoded),
            score,
        })
    }

    candidates.sort((a, b) => b.score - a.score)
    const deduped: SiteSearchHit[] = []
    for (const item of candidates) {
        const tpl = resolveSiteSearchTemplate(item.link.url)
        if (!tpl || seenTemplates.has(tpl)) {
            continue
        }
        seenTemplates.add(tpl)
        deduped.push(item)
        if (deduped.length >= 3) {
            break
        }
    }
    if (deduped.length === 0) {
        const builtin = matchBuiltinSiteSearch(siteQuery, searchTerm)
        if (builtin) {
            deduped.push({
                link: {
                    id: `builtin-${builtin.host}`,
                    title: builtin.label,
                    url: `https://${builtin.host}`,
                    isQuickLink: false,
                },
                label: builtin.label,
                searchTerm,
                targetUrl: builtin.targetUrl,
                score: 900,
            })
        }
    }
    return deduped
}

interface DirectCommandSpec {
    id: string
    title: string
    subtitle: string
    tag: string
    aliases: readonly string[]
    run: () => void
}

const DIRECT_COMMAND_SPECS: readonly DirectCommandSpec[] = [
    {
        id: 'direct-cmd-focus',
        title: '开启全屏番茄钟专注',
        subtitle: '自动退隐控制栏，可联动专注伴音',
        tag: '命令',
        aliases: ['focus', '专注', '番茄'],
        run: () => {
            closeSpotlight()
            document.dispatchEvent(new CustomEvent('addon-focus-command', { detail: { minutes: 25, start: true } }))
        },
    },
    {
        id: 'direct-cmd-mute',
        title: '静音 / 恢复环境音',
        subtitle: '平滑淡出挂起或按上次预设恢复',
        tag: '命令',
        aliases: ['mute', '静音'],
        run: () => {
            closeSpotlight()
            document.dispatchEvent(new CustomEvent('addon-soundscape-command', { detail: { type: 'toggle-mute' } }))
        },
    },
    {
        id: 'direct-cmd-rain',
        title: '开启 / 关闭折射雨窗',
        subtitle: '玻璃雨滴折射 · 再次执行可关闭',
        tag: '命令',
        aliases: ['rain', '雨窗'],
        run: () => {
            closeSpotlight()
            dispatchRainToggle()
        },
    },
    {
        id: 'direct-cmd-sound',
        title: '打开声场混音面板',
        subtitle: '预设音景、雨窗模式与专注伴音',
        tag: '命令',
        aliases: ['sound', 'soundscape', '声场', '混音'],
        run: () => {
            closeSpotlight()
            document.dispatchEvent(new CustomEvent('addon-soundscape-command', { detail: { type: 'toggle' } }))
        },
    },
    {
        id: 'direct-cmd-notes',
        title: '打开 / 隐藏悬浮笔记',
        subtitle: '直接输入 notes 或点击右上角笔记图标',
        tag: '命令',
        aliases: ['notes', 'note', '笔记'],
        run: () => {
            closeSpotlight()
            document.dispatchEvent(new Event('addon-notes-command'))
        },
    },
    {
        id: 'direct-cmd-nextbg',
        title: '切换下一张壁纸',
        subtitle: '刷新背景并触发 OKLCH 护眼',
        tag: '命令',
        aliases: ['nextbg', '壁纸'],
        run: () => {
            closeSpotlight()
            void backgroundUpdate({ refresh: new Event('click') })
            showAddonToast('正在切换背景壁纸')
        },
    },
    {
        id: 'direct-cmd-settings',
        title: '打开偏好设置',
        subtitle: '展开 LumenTab 右侧实时预览抽屉',
        tag: '命令',
        aliases: ['settings', 'setting', '设置'],
        run: () => {
            closeSpotlight()
            document.dispatchEvent(new CustomEvent('toggle-settings'))
        },
    },
    {
        id: 'direct-cmd-add',
        title: '批量添加快速链接',
        subtitle: '支持多行粘贴网址 / Markdown 或导入书签',
        tag: '命令',
        aliases: ['add', '添加'],
        run: () => {
            closeSpotlight()
            openQuickAddDialog()
        },
    },
]

export function matchDirectCommands(trimmed: string): SpotlightRow[] {
    const clean = trimmed.trim()
    if (!clean) {
        return []
    }
    const lower = clean.toLowerCase()
    const focusMinMatch = lower.match(/^focus\s+(\d{1,3})$/)
    if (focusMinMatch) {
        const mins = Math.max(1, Math.min(180, Number(focusMinMatch[1])))
        return [{
            id: `direct-cmd-focus-${mins}`,
            title: `开启 ${mins} 分钟全屏番茄钟`,
            subtitle: '自动退隐控制栏，可联动专注伴音',
            tag: '命令',
            score: 950,
            action: () => {
                closeSpotlight()
                document.dispatchEvent(
                    new CustomEvent('addon-focus-command', { detail: { minutes: mins, start: true } }),
                )
                showAddonToast(`已开启 ${mins} 分钟专注`)
            },
        }]
    }

    const hasCjk = /[\u4e00-\u9fff]/.test(clean)
    if (!hasCjk && lower.length < 3) {
        return []
    }

    const hits: SpotlightRow[] = []
    for (const spec of DIRECT_COMMAND_SPECS) {
        let best = 0
        for (const alias of spec.aliases) {
            if (alias === lower) {
                best = Math.max(best, 880)
            } else if (lower.length >= 3 && alias.startsWith(lower)) {
                best = Math.max(best, 760)
            }
        }
        if (best > 0) {
            hits.push({
                id: spec.id,
                title: spec.title,
                subtitle: spec.subtitle,
                tag: spec.tag,
                score: best,
                action: spec.run,
            })
        }
    }

    if (
        lower === 'preset' || lower === '预设' || lower === '音景' || (lower.length >= 3 && 'preset'.startsWith(lower))
    ) {
        for (const { preset } of matchPresetCommands('> preset')) {
            hits.push({
                id: `direct-preset-${preset.id}`,
                title: `声场预设：${preset.label}`,
                subtitle: `切换至「${preset.label}」并开始播放`,
                tag: '预设',
                score: lower === 'preset' || hasCjk ? 870 : 750,
                action: () => {
                    closeSpotlight()
                    document.dispatchEvent(
                        new CustomEvent('addon-soundscape-command', { detail: { type: 'preset', value: preset.id } }),
                    )
                    showAddonToast(`已切换声场预设：${preset.label}`)
                },
            })
        }
    }

    return hits
}

const SEARCH_ENGINE_META: Record<Exclude<SearchEngines, 'default' | 'custom'>, { name: string; url: string }> = {
    google: { name: 'Google', url: 'https://www.google.com/search?q=%s' },
    ddg: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s' },
    startpage: { name: 'Startpage', url: 'https://www.startpage.com/do/search?query=%s' },
    qwant: { name: 'Qwant', url: 'https://www.qwant.com/?q=%s' },
    yahoo: { name: 'Yahoo', url: 'https://search.yahoo.com/search?q=%s' },
    bing: { name: 'Bing', url: 'https://www.bing.com/search?q=%s' },
    brave: { name: 'Brave', url: 'https://search.brave.com/search?q=%s' },
    ecosia: { name: 'Ecosia', url: 'https://www.ecosia.org/search?q=%s' },
    lilo: { name: 'Lilo', url: 'https://search.lilo.org/?q=%s' },
    baidu: { name: 'Baidu', url: 'https://www.baidu.com/s?wd=%s' },
}

export interface FallbackSearchSpec {
    title: string
    subtitle: string
    url?: string
    useBrowserSearch?: boolean
}

export function canUseBrowserDefaultSearch(): boolean {
    return !IS_MOBILE &&
        (PLATFORM === 'chrome' || PLATFORM === 'firefox') &&
        typeof (EXTENSION as typeof chrome | undefined)?.search?.query === 'function'
}

export function resolveFallbackSearch(
    query: string,
    searchbar?: Partial<Searchbar>,
    canBrowserSearch = canUseBrowserDefaultSearch(),
): FallbackSearchSpec {
    const encoded = encodeURIComponent(query)
    const engine = searchbar?.engine ?? 'default'

    if (engine === 'custom') {
        const rawTemplate = (searchbar?.request ?? '').trim()
        if (rawTemplate.includes('%s') && !/\s/.test(rawTemplate)) {
            const candidate = /^https?:\/\//i.test(rawTemplate) ? rawTemplate : `https://${rawTemplate}`
            try {
                const targetUrl = candidate.replace('%s', encoded)
                const parsed = new URL(targetUrl)
                if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
                    return {
                        title: `在 ${parsed.hostname} 搜索 “${query}”`,
                        subtitle: '使用自定义搜索引擎查找',
                        url: targetUrl,
                    }
                }
            } catch {
                // Fall back to Google below when custom URL template is invalid
            }
        }
        return {
            title: `在 Google 搜索 “${query}”`,
            subtitle: '自定义搜索引擎无效，回落 Google',
            url: `https://www.google.com/search?q=${encoded}`,
        }
    }

    if (engine === 'default') {
        if (canBrowserSearch) {
            return {
                title: `使用浏览器默认引擎搜索 “${query}”`,
                subtitle: '调用浏览器当前默认搜索引擎查找',
                useBrowserSearch: true,
            }
        }
        return {
            title: `在 Google 搜索 “${query}”`,
            subtitle: '未授权浏览器默认搜索，回落 Google（可在设置切换引擎）',
            url: `https://www.google.com/search?q=${encoded}`,
        }
    }

    const meta = SEARCH_ENGINE_META[engine] ?? SEARCH_ENGINE_META.google
    return {
        title: `在 ${meta.name} 搜索 “${query}”`,
        subtitle: `使用当前默认搜索引擎（${meta.name}）查找`,
        url: meta.url.replace('%s', encoded),
    }
}

export function matchPresetCommands(rawQuery: string): Array<{ preset: SoundscapePreset; score: number }> {
    const text = rawQuery.replace(/^>/, '').trim()
    const lower = text.toLowerCase()
    const presetMatch = text.match(/^preset(?:\s+(.+))?$/i)
    const shouldShow = !!presetMatch || 'preset'.includes(lower) || '预设'.includes(lower) ||
        '音景'.includes(lower) || !lower
    if (!shouldShow) {
        return []
    }
    const queryName = presetMatch?.[1]?.trim() ?? ''
    const results: Array<{ preset: SoundscapePreset; score: number }> = []
    for (const preset of SOUNDSCAPE_PRESETS) {
        if (!queryName) {
            results.push({ preset, score: presetMatch ? 940 : 815 })
            continue
        }
        const labelHit = matchesWithPinyin(preset.label, queryName)
        const idHit = matchesWithPinyin(preset.id, queryName)
        if (labelHit.matched || idHit.matched) {
            results.push({ preset, score: Math.max(labelHit.score, idHit.score) + 220 })
        }
    }
    return results.sort((a, b) => b.score - a.score)
}

interface SpotlightRow {
    id: string
    section?: string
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
let tpAuthChipEl: HTMLButtonElement | null = null

let open = false
let activeRows: SpotlightRow[] = []
let activeIndex = 0
let cachedLinks: LinkElem[] = []
let cachedBookmarks: TeleportResultItem[] = []
let cachedGroups: string[] = []
let cachedSearchbar: Searchbar | undefined
let cachedQuicklinksOn = true
let cachedFrecency: Record<string, FrecencyEntry> = {}
let recentTabs: TeleportResultItem[] = []
let teleportTabs: TeleportResultItem[] = []
let teleportBookmarks: TeleportResultItem[] = []
let teleportNeedsAuth = false
let tpSeq = 0
let tpTimer: ReturnType<typeof setTimeout> | undefined

export function isSpotlightOpen(): boolean {
    return open
}

function isImeEvent(event: KeyboardEvent): boolean {
    return Boolean(event.isComposing || event.keyCode === 229)
}

function navigateUrl(url: string, newTab: boolean): void {
    if (!url.startsWith('https://') && !url.startsWith('http://')) return
    if (newTab) {
        const tabsCreate = PLATFORM !== 'online' ? (EXTENSION as typeof chrome | undefined)?.tabs?.create : undefined
        if (typeof tabsCreate === 'function') {
            void tabsCreate({ url })
            return
        }
        globalThis.open(url, '_blank', 'noopener,noreferrer')
    } else {
        globalThis.location.href = url
    }
}

function dispatchRainMode(mode: 'off' | 'window'): void {
    document.dispatchEvent(new CustomEvent('addon-soundscape-command', { detail: { type: 'rain', value: mode } }))
    showAddonToast(mode === 'off' ? '已关闭雨窗' : '已开启雨窗')
}

function dispatchRainToggle(): void {
    document.dispatchEvent(new CustomEvent('addon-soundscape-command', { detail: { type: 'rain', value: 'toggle' } }))
}

function triggerTeleportAuth(): void {
    void requestTeleportPermissions().then((perm) => {
        teleportNeedsAuth = perm.supported && !perm.allGranted
        updateTeleportAuthChip()
        if (perm.tabs || perm.bookmarks) {
            showAddonToast('已开启标签页与书签搜索')
            if (perm.tabs) {
                void listRecentOpenTabs(4).then((tabs) => {
                    recentTabs = tabs
                    if (open && inputEl && !inputEl.value.trim()) renderList()
                })
            }
            if (perm.bookmarks) {
                void listAllBookmarks().then((items) => {
                    cachedBookmarks = items
                    if (open && inputEl?.value.trim()) renderList()
                })
            }
            if (inputEl?.value.trim()) {
                scheduleTeleportSearch(inputEl.value)
            } else if (open) {
                renderList()
            }
        }
        inputEl?.focus({ preventScroll: true })
    })
}

function buildLandingRows(): SpotlightRow[] {
    const rows: SpotlightRow[] = []
    const rainOn = readAddonConfig().soundscape.rainMode === 'window'

    if (cachedLinks.length === 0) {
        rows.push({
            id: 'onboard-add-links',
            section: '开始使用',
            title: '添加常用网站',
            subtitle: '点选常用推荐、多行粘贴网址，或从浏览器书签导入',
            tag: '添加',
            score: 1000,
            action: () => {
                closeSpotlight()
                openQuickAddDialog()
            },
        })
        if (teleportNeedsAuth) {
            rows.push({
                id: 'onboard-auth-teleport',
                section: '开始使用',
                title: '开启书签与标签页搜索',
                subtitle: '按需授权，搜索浏览器书签与已打开标签页',
                tag: '授权',
                score: 990,
                action: () => {
                    triggerTeleportAuth()
                },
            })
        }
    } else {
        const homepageIconsVisible = cachedQuicklinksOn && !readAddonConfig().groupSwitch.collapsed
        if (!homepageIconsVisible) {
            const topLinks = [...cachedLinks]
                .sort((a, b) =>
                    computeFrecencyBoost(cachedFrecency[b.url]) - computeFrecencyBoost(cachedFrecency[a.url])
                )
                .slice(0, 5)
            for (const link of topLinks) {
                rows.push({
                    id: `landing-link-${link._id}`,
                    section: '常用网站',
                    title: link.title || inferTitleFromUrl(link.url),
                    subtitle: link.url,
                    tag: '直达',
                    score: 1000,
                    action: (newTab) => {
                        recordLinkFrecency(link.url)
                        closeSpotlight()
                        navigateUrl(link.url, newTab)
                    },
                })
            }
        }

        for (const tab of recentTabs.slice(0, 2)) {
            rows.push({
                id: `recent-${tab.id}`,
                section: '最近标签页',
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
    }

    rows.push(
        {
            id: 'quick-focus',
            section: '快捷操作',
            title: '开启全屏番茄钟专注',
            subtitle: '输入 focus 或 focus 45 · 自动退隐控制栏',
            tag: '专注',
            score: 880,
            action: () => {
                closeSpotlight()
                document.dispatchEvent(new CustomEvent('addon-focus-command', { detail: { minutes: 25, start: true } }))
            },
        },
        {
            id: 'quick-rain-window',
            section: '快捷操作',
            title: rainOn ? '关闭折射雨窗' : '开启折射雨窗',
            subtitle: 'WebGL2 玻璃雨滴，跨域壁纸自动回落细雨',
            tag: '雨窗',
            score: 860,
            action: () => {
                closeSpotlight()
                dispatchRainToggle()
            },
        },
        {
            id: 'quick-mute',
            section: '快捷操作',
            title: '静音 / 恢复环境音',
            subtitle: '输入 mute · 平滑淡出或按上次预设恢复',
            tag: '声音',
            score: 840,
            action: () => {
                closeSpotlight()
                document.dispatchEvent(new CustomEvent('addon-soundscape-command', { detail: { type: 'toggle-mute' } }))
            },
        },
        {
            id: 'quick-settings',
            section: '快捷操作',
            title: '打开偏好设置',
            subtitle: '展开 LumenTab 右侧实时预览抽屉',
            tag: '设置',
            score: 820,
            action: () => {
                closeSpotlight()
                document.dispatchEvent(new CustomEvent('toggle-settings'))
            },
        },
    )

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

    // > rain [off|window]
    const rainMatch = lower.match(/^rain(?:\s+(off|window))?$/)
    if (rainMatch || 'rain'.includes(lower) || '雨窗'.includes(lower) || !lower) {
        const requested = rainMatch?.[1] as 'off' | 'window' | undefined
        const variants: Array<{ mode: 'off' | 'window'; title: string; sub: string; score: number }> = requested
            ? [{ mode: requested, title: `雨窗模式：${requested}`, sub: '切换玻璃折射雨窗', score: 990 }]
            : [
                { mode: 'window', title: '开启折射雨窗', sub: '> rain window', score: 870 },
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

    // > add [url | title url | markdown]
    const addMatch = text.match(/^add(?:\s+(.+))?$/i)
    if (addMatch || 'add'.includes(lower) || '添加'.includes(lower) || '收藏'.includes(lower) || !lower) {
        const arg = addMatch?.[1]?.trim() ?? ''
        if (arg) {
            const parsed = parseSingleLinkLine(arg)
            if (parsed) {
                rows.push({
                    id: 'cmd-add-single',
                    title: `添加链接：${parsed.title}`,
                    subtitle: parsed.url,
                    tag: '添加',
                    score: 995,
                    action: () => {
                        closeSpotlight()
                        void quickLinks(undefined, { addLinks: [parsed] })
                        document.dispatchEvent(new CustomEvent('addon-group-command', { detail: { action: 'expand' } }))
                        showAddonToast(`已添加：${parsed.title}`)
                    },
                })
            }
        }
        rows.push({
            id: 'cmd-add-bulk',
            title: '批量添加快速链接',
            subtitle: '> add · 支持多行粘贴网址与导入书签',
            tag: '添加',
            score: addMatch ? 920 : 845,
            action: () => {
                closeSpotlight()
                openQuickAddDialog(arg)
            },
        })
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

    // > preset [id|label|pinyin]
    for (const { preset, score } of matchPresetCommands(rawQuery)) {
        rows.push({
            id: `cmd-preset-${preset.id}`,
            title: `声场预设：${preset.label}`,
            subtitle: `> preset ${preset.id}`,
            tag: '预设',
            score,
            action: () => {
                closeSpotlight()
                document.dispatchEvent(
                    new CustomEvent('addon-soundscape-command', { detail: { type: 'preset', value: preset.id } }),
                )
                showAddonToast(`已切换声场预设：${preset.label}`)
            },
        })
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
            title: '静音 / 恢复环境音',
            subtitle: 'mute · 淡出挂起或按上次预设恢复',
            tag: '静音',
            kw: 'mute 静音 声音 关闭',
            run: () => {
                closeSpotlight()
                document.dispatchEvent(new CustomEvent('addon-soundscape-command', { detail: { type: 'toggle-mute' } }))
            },
        },
        {
            id: 'cmd-soundscape',
            title: '打开声场混音面板',
            subtitle: 'sound · 预设音景、雨窗模式与专注伴音',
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
            subtitle: 'notes · 快速记录临时想法',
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

    const rows: SpotlightRow[] = []

    const siteSearchCandidates: SiteSearchCandidate[] = [
        ...cachedLinks.map((link) => ({ _id: link._id, title: link.title, url: link.url, isQuickLink: true })),
        ...cachedBookmarks.map((bm) => ({ id: bm.id, title: bm.title, url: bm.url, isQuickLink: false })),
    ]
    const siteSearchHits = matchSiteSearchFromLinks(trimmed, siteSearchCandidates, cachedFrecency)
    for (let i = 0; i < siteSearchHits.length; i++) {
        const hit = siteSearchHits[i]
        rows.push({
            id: `site-search-${hit.link._id ?? hit.link.id ?? i}`,
            title: `在 ${hit.label} 站内搜索 “${hit.searchTerm}”`,
            subtitle: hit.targetUrl,
            tag: '站内搜',
            score: 980 - i + Math.min(18, Math.round(hit.score / 80)),
            action: (newTab) => {
                recordLinkFrecency(hit.link.url)
                closeSpotlight()
                navigateUrl(hit.targetUrl, newTab)
            },
        })
    }

    rows.push(...matchDirectCommands(trimmed))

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
            score: bm.score + computeFrecencyBoost(cachedFrecency[bm.url]),
            action: (newTab) => {
                recordLinkFrecency(bm.url)
                closeSpotlight()
                navigateUrl(bm.url, newTab)
            },
        })
    }

    for (const link of cachedLinks) {
        const hit = matchLinkWithAliases(link, trimmed)
        if (hit.matched) {
            const frecencyBoost = computeFrecencyBoost(cachedFrecency[link.url])
            rows.push({
                id: `link-${link._id}`,
                title: link.title || link.url,
                subtitle: link.url,
                tag: '链接',
                score: hit.score + 30 + frecencyBoost,
                action: (newTab) => {
                    recordLinkFrecency(link.url)
                    closeSpotlight()
                    navigateUrl(link.url, newTab)
                },
            })
        }
    }

    const directUrl = normalizeLinkUrl(trimmed)
    if (directUrl) {
        const inferredTitle = inferTitleFromUrl(directUrl)
        rows.push({
            id: 'direct-url',
            title: `访问 ${directUrl}`,
            subtitle: '直接打开网址',
            tag: '直达',
            score: 520,
            action: (newTab) => {
                closeSpotlight()
                navigateUrl(directUrl, newTab)
            },
        })
        rows.push({
            id: 'bookmark-direct-url',
            title: `收藏到当前分组：${inferredTitle}`,
            subtitle: directUrl,
            tag: '收藏',
            score: 510,
            action: () => {
                closeSpotlight()
                void quickLinks(undefined, { addLinks: [{ title: inferredTitle, url: directUrl }] })
                document.dispatchEvent(new CustomEvent('addon-group-command', { detail: { action: 'expand' } }))
                showAddonToast(`已添加：${inferredTitle}`)
            },
        })
    }

    const fallback = resolveFallbackSearch(trimmed, cachedSearchbar)
    rows.push({
        id: 'fallback-search',
        title: fallback.title,
        subtitle: fallback.subtitle,
        tag: '搜索',
        score: 100,
        action: (newTab) => {
            closeSpotlight()
            if (fallback.useBrowserSearch) {
                try {
                    ;(EXTENSION as typeof chrome).search.query({
                        disposition: newTab ? 'NEW_TAB' : 'CURRENT_TAB',
                        text: trimmed,
                    })
                    return
                } catch {
                    // Safe fallback if permission is unavailable at runtime
                }
            }
            navigateUrl(fallback.url ?? `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`, newTab)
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
    let lastSection: string | undefined
    for (let i = 0; i < activeRows.length; i++) {
        const row = activeRows[i]
        if (row.section && row.section !== lastSection) {
            lastSection = row.section
            const sectionEl = document.createElement('div')
            sectionEl.className = 'addon-spot-section'
            sectionEl.setAttribute('aria-hidden', 'true')
            sectionEl.textContent = row.section
            listEl.appendChild(sectionEl)
        }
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
    if (!trimmed || trimmed.startsWith('>')) {
        teleportTabs = []
        teleportBookmarks = []
        return
    }
    tpTimer = globalThis.setTimeout(() => {
        void searchBrowserTeleport(trimmed).then((res) => {
            if (seq !== tpSeq) return
            teleportTabs = res.tabs
            teleportBookmarks = res.bookmarks
            teleportNeedsAuth = res.perm.supported && !res.perm.allGranted
            updateTeleportAuthChip()
            renderList()
        })
    }, 60)
}

function updateTeleportAuthChip(): void {
    tpAuthChipEl?.classList.toggle('hidden', !teleportNeedsAuth)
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
    inputEl.placeholder = '搜网站、书签、算术，或 “bz 关键词” 站内搜…'
    inputEl.setAttribute('aria-label', 'Spotlight 输入')

    const hint = document.createElement('span')
    hint.className = 'addon-spot-hint'
    hint.textContent = 'ESC'

    head.append(icon, badgeEl, inputEl, hint)

    listEl = document.createElement('div')
    listEl.id = 'addon-spotlight-list'
    listEl.setAttribute('role', 'listbox')

    const footer = document.createElement('div')
    footer.className = 'addon-spot-footer'

    const addChip = document.createElement('button')
    addChip.type = 'button'
    addChip.className = 'addon-spot-chip'
    addChip.textContent = '+ 添加链接'
    addChip.addEventListener('click', () => {
        closeSpotlight()
        openQuickAddDialog()
    })
    footer.appendChild(addChip)

    const cmdChip = document.createElement('button')
    cmdChip.type = 'button'
    cmdChip.className = 'addon-spot-chip'
    cmdChip.textContent = '> 全部命令'
    cmdChip.addEventListener('click', () => {
        if (!inputEl) return
        inputEl.value = '> '
        activeIndex = 0
        renderList()
        inputEl.focus({ preventScroll: true })
        const len = inputEl.value.length
        inputEl.setSelectionRange(len, len)
    })
    footer.appendChild(cmdChip)

    tpAuthChipEl = document.createElement('button')
    tpAuthChipEl.type = 'button'
    tpAuthChipEl.className = 'addon-spot-chip hidden'
    tpAuthChipEl.textContent = '开启书签搜'
    tpAuthChipEl.addEventListener('click', () => {
        triggerTeleportAuth()
    })
    footer.appendChild(tpAuthChipEl)

    const kbdLegend = document.createElement('span')
    kbdLegend.className = 'addon-spot-kbd-hint'
    kbdLegend.textContent = 'Alt+Q 盲打 · ↑↓ 选 · Enter 确认'
    footer.appendChild(kbdLegend)

    panelEl.append(head, listEl, footer)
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
        if (event.key === 'Tab' && activeRows.length > 0) {
            event.preventDefault()
            const delta = event.shiftKey ? -1 : 1
            activeIndex = (activeIndex + delta + activeRows.length) % activeRows.length
            updateActiveHighlight()
            return
        }
        if (event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey) {
            if (event.code === 'KeyN' && activeRows.length > 0) {
                event.preventDefault()
                activeIndex = (activeIndex + 1) % activeRows.length
                updateActiveHighlight()
                return
            }
            if (event.code === 'KeyP' && activeRows.length > 0) {
                event.preventDefault()
                activeIndex = (activeIndex - 1 + activeRows.length) % activeRows.length
                updateActiveHighlight()
                return
            }
        }
        if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && /^Digit[1-9]$/.test(event.code)) {
            const idx = Number(event.code.slice(5)) - 1
            if (activeRows[idx]) {
                event.preventDefault()
                void activeRows[idx].action(false)
                return
            }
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

function ensureInputFocused(): void {
    if (!open || !inputEl) return
    if (document.activeElement !== inputEl) {
        inputEl.focus({ preventScroll: true })
        const len = inputEl.value.length
        inputEl.setSelectionRange(len, len)
    }
}

export function openSpotlight(initialQuery = ''): void {
    ensureDom()
    if (!panelEl || !inputEl) return

    open = true
    document.body.classList.add('addon-search-open')
    document.getElementById('addon-search-toggle')?.classList.add('is-active')
    panelEl.classList.add('is-open')
    // Flush layout so visibility: visible is active immediately before calling .focus()
    void panelEl.offsetWidth

    inputEl.value = initialQuery
    activeIndex = 0
    teleportTabs = []
    teleportBookmarks = []
    cachedFrecency = readAddonConfig().spotlight.frecency
    renderList()
    ensureInputFocused()

    if (initialQuery.trim()) {
        scheduleTeleportSearch(initialQuery)
    }

    void storage.sync.get().then((sync) => {
        cachedLinks = Object.values(sync).filter((val): val is LinkElem => isLink(val) && isElem(val))
        cachedGroups = Array.isArray(sync.linkgroups?.groups) ? sync.linkgroups.groups : []
        cachedSearchbar = sync.searchbar
        cachedQuicklinksOn = sync.quicklinks !== false
        renderList()
    })

    void getTeleportPermissionState().then((perm) => {
        teleportNeedsAuth = perm.supported && !perm.allGranted
        updateTeleportAuthChip()
        if (open && inputEl && !inputEl.value.trim()) renderList()
        if (perm.tabs) {
            void listRecentOpenTabs(4).then((tabs) => {
                recentTabs = tabs
                if (inputEl && !inputEl.value.trim()) renderList()
            })
        } else {
            recentTabs = []
        }
        if (perm.bookmarks) {
            void listAllBookmarks().then((items) => {
                cachedBookmarks = items
                if (open && inputEl?.value.trim()) renderList()
            })
        } else {
            cachedBookmarks = []
        }
    })

    requestAnimationFrame(ensureInputFocused)
    globalThis.setTimeout(ensureInputFocused, 40)
    globalThis.setTimeout(ensureInputFocused, 120)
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
