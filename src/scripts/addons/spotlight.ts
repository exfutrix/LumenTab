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
import {
    computeFrecencyBoost,
    type FrecencyEntry,
    getFrecencyEntry,
    markSpotlightOnboarded,
    readAddonConfig,
    recordLinkFrecency,
} from './addon-store.ts'
import { showAddonToast } from './addon-toast.ts'
import { addonText } from './addon-i18n.ts'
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
        const score = hit.score + quickBonus + computeFrecencyBoost(getFrecencyEntry(frecency, link.url))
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
    title: () => string
    subtitle: () => string
    tag: () => string
    aliases: readonly string[]
    run: () => void
}

const DIRECT_COMMAND_SPECS: readonly DirectCommandSpec[] = [
    {
        id: 'direct-cmd-focus',
        title: () => addonText('开启全屏番茄钟专注', 'Start fullscreen Pomodoro'),
        subtitle: () => addonText('自动退隐控制栏，可联动专注伴音', 'Hides controls with optional focus audio'),
        tag: () => addonText('命令', 'Cmd'),
        aliases: ['focus', '专注', '番茄'],
        run: () => {
            closeSpotlight()
            document.dispatchEvent(new CustomEvent('addon-focus-command', { detail: { minutes: 25, start: true } }))
        },
    },
    {
        id: 'direct-cmd-mute',
        title: () => addonText('静音 / 恢复环境音', 'Mute / resume soundscape'),
        subtitle: () => addonText('平滑淡出挂起或按上次预设恢复', 'Smoothly fades out or restores last preset'),
        tag: () => addonText('命令', 'Cmd'),
        aliases: ['mute', '静音'],
        run: () => {
            closeSpotlight()
            document.dispatchEvent(new CustomEvent('addon-soundscape-command', { detail: { type: 'toggle-mute' } }))
        },
    },
    {
        id: 'direct-cmd-rain',
        title: () => addonText('开启 / 关闭折射雨窗', 'Toggle rain window'),
        subtitle: () => addonText('玻璃雨滴折射 · 再次执行可关闭', 'Glass raindrop refraction · run again to turn off'),
        tag: () => addonText('命令', 'Cmd'),
        aliases: ['rain', '雨窗'],
        run: () => {
            closeSpotlight()
            dispatchRainToggle()
        },
    },
    {
        id: 'direct-cmd-sound',
        title: () => addonText('打开声场混音面板', 'Open soundscape mixer'),
        subtitle: () => addonText('预设音景、雨窗模式与专注伴音', 'Ambient presets, rain window & focus audio'),
        tag: () => addonText('命令', 'Cmd'),
        aliases: ['sound', 'soundscape', '声场', '混音'],
        run: () => {
            closeSpotlight()
            document.dispatchEvent(new CustomEvent('addon-soundscape-command', { detail: { type: 'toggle' } }))
        },
    },
    {
        id: 'direct-cmd-notes',
        title: () => addonText('打开 / 隐藏悬浮笔记', 'Toggle floating notes'),
        subtitle: () =>
            addonText('直接输入 notes 或点击右上角笔记图标', 'Type notes or click the top-right notes icon'),
        tag: () => addonText('命令', 'Cmd'),
        aliases: ['notes', 'note', '笔记'],
        run: () => {
            closeSpotlight()
            document.dispatchEvent(new Event('addon-notes-command'))
        },
    },
    {
        id: 'direct-cmd-nextbg',
        title: () => addonText('切换下一张壁纸', 'Next wallpaper'),
        subtitle: () => addonText('刷新背景并触发 OKLCH 护眼', 'Refresh background & OKLCH contrast guard'),
        tag: () => addonText('命令', 'Cmd'),
        aliases: ['nextbg', '壁纸'],
        run: () => {
            closeSpotlight()
            void backgroundUpdate({ refresh: new Event('click') })
            showAddonToast(addonText('正在切换背景壁纸', 'Switching wallpaper'))
        },
    },
    {
        id: 'direct-cmd-settings',
        title: () => addonText('打开偏好设置', 'Open settings'),
        subtitle: () => addonText('展开 LumenTab 右侧实时预览抽屉', 'Open LumenTab side drawer'),
        tag: () => addonText('命令', 'Cmd'),
        aliases: ['settings', 'setting', '设置'],
        run: () => {
            closeSpotlight()
            document.dispatchEvent(new CustomEvent('toggle-settings'))
        },
    },
    {
        id: 'direct-cmd-add',
        title: () => addonText('批量添加快速链接', 'Add / manage links'),
        subtitle: () =>
            addonText('支持多行粘贴网址 / Markdown 或导入书签', 'Paste URLs, Markdown links, or import bookmarks'),
        tag: () => addonText('命令', 'Cmd'),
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
            title: addonText(`开启 ${mins} 分钟全屏番茄钟`, `Start ${mins}-min fullscreen Pomodoro`),
            subtitle: addonText('自动退隐控制栏，可联动专注伴音', 'Hides controls with optional focus audio'),
            tag: addonText('命令', 'Cmd'),
            score: 950,
            action: () => {
                closeSpotlight()
                document.dispatchEvent(
                    new CustomEvent('addon-focus-command', { detail: { minutes: mins, start: true } }),
                )
                showAddonToast(addonText(`已开启 ${mins} 分钟专注`, `Started ${mins}-min focus`))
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
                title: spec.title(),
                subtitle: spec.subtitle(),
                tag: spec.tag(),
                score: best,
                action: spec.run,
            })
        }
    }

    if (
        lower === 'preset' || lower === '预设' || lower === '音景' || (lower.length >= 3 && 'preset'.startsWith(lower))
    ) {
        for (const { preset } of matchPresetCommands('> preset')) {
            const label = addonText(preset.label, preset.labelEn)
            hits.push({
                id: `direct-preset-${preset.id}`,
                title: addonText(`声场预设：${label}`, `Preset: ${label}`),
                subtitle: addonText(`切换至「${label}」并开始播放`, `Switch to "${label}" and play`),
                tag: addonText('预设', 'Preset'),
                score: lower === 'preset' || hasCjk ? 870 : 750,
                action: () => {
                    closeSpotlight()
                    document.dispatchEvent(
                        new CustomEvent('addon-soundscape-command', { detail: { type: 'preset', value: preset.id } }),
                    )
                    showAddonToast(addonText(`已切换声场预设：${label}`, `Preset: ${label}`))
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
                        title: addonText(
                            `在 ${parsed.hostname} 搜索 “${query}”`,
                            `Search ${parsed.hostname} for "${query}"`,
                        ),
                        subtitle: addonText('使用自定义搜索引擎查找', 'Search with custom engine'),
                        url: targetUrl,
                    }
                }
            } catch {
                // Fall back to Google below when custom URL template is invalid
            }
        }
        return {
            title: addonText(`在 Google 搜索 “${query}”`, `Search Google for "${query}"`),
            subtitle: addonText('自定义搜索引擎无效，回落 Google', 'Invalid custom engine, falling back to Google'),
            url: `https://www.google.com/search?q=${encoded}`,
        }
    }

    if (engine === 'default') {
        if (canBrowserSearch) {
            return {
                title: addonText(`使用浏览器默认引擎搜索 “${query}”`, `Search default engine for "${query}"`),
                subtitle: addonText('调用浏览器当前默认搜索引擎查找', 'Uses your browser default search engine'),
                useBrowserSearch: true,
            }
        }
        return {
            title: addonText(`在 Google 搜索 “${query}”`, `Search Google for "${query}"`),
            subtitle: addonText(
                '未授权浏览器默认搜索，回落 Google（可在设置切换引擎）',
                'Default search unavailable, using Google (change in settings)',
            ),
            url: `https://www.google.com/search?q=${encoded}`,
        }
    }

    const meta = SEARCH_ENGINE_META[engine] ?? SEARCH_ENGINE_META.google
    return {
        title: addonText(`在 ${meta.name} 搜索 “${query}”`, `Search ${meta.name} for "${query}"`),
        subtitle: addonText(`使用当前默认搜索引擎（${meta.name}）查找`, `Search with ${meta.name}`),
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
let addChipEl: HTMLButtonElement | null = null
let cmdChipEl: HTMLButtonElement | null = null
let kbdLegendEl: HTMLSpanElement | null = null

let open = false
let activeRows: SpotlightRow[] = []
let activeIndex = 0
let selectionSource: 'keyboard' | 'pointer' | 'none' = 'none'
let cachedLinks: LinkElem[] = []
let cachedBookmarks: TeleportResultItem[] = []
let cachedGroups: string[] = []
let cachedSearchbar: Searchbar | undefined
let cachedLinkNewTab = false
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
            try {
                const res = tabsCreate({ url }) as unknown as Promise<unknown> | undefined
                if (res && typeof res.catch === 'function') {
                    res.catch(() => {
                        globalThis.open(url, '_blank', 'noopener,noreferrer')
                    })
                }
                return
            } catch {
                // Fall back to standard new-tab open if tabs.create fails
            }
        }
        globalThis.open(url, '_blank', 'noopener,noreferrer')
    } else {
        globalThis.location.href = url
    }
}

function dispatchRainMode(mode: 'off' | 'window'): void {
    document.dispatchEvent(new CustomEvent('addon-soundscape-command', { detail: { type: 'rain', value: mode } }))
    showAddonToast(
        mode === 'off' ? addonText('已关闭雨窗', 'Rain window off') : addonText('已开启雨窗', 'Rain window on'),
    )
}

function dispatchRainToggle(): void {
    document.dispatchEvent(new CustomEvent('addon-soundscape-command', { detail: { type: 'rain', value: 'toggle' } }))
}

function triggerTeleportAuth(): void {
    void requestTeleportPermissions().then((perm) => {
        teleportNeedsAuth = perm.supported && !perm.allGranted
        updateTeleportAuthChip()
        if (perm.tabs || perm.bookmarks) {
            showAddonToast(addonText('已开启标签页与书签搜索', 'Tab & bookmark search enabled'))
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
        } else {
            showAddonToast(addonText('未授予标签页/书签权限', 'Tabs/bookmarks permission not granted'))
        }
        inputEl?.focus({ preventScroll: true })
    })
}

function buildLandingRows(): SpotlightRow[] {
    const rows: SpotlightRow[] = []
    const rainOn = readAddonConfig().soundscape.rainMode === 'window'
    const startSection = addonText('开始使用', 'Get started')
    const quickSection = addonText('快捷操作', 'Quick actions')

    if (cachedLinks.length === 0) {
        rows.push({
            id: 'onboard-add-links',
            section: startSection,
            title: addonText('添加常用网站', 'Add favorite sites'),
            subtitle: addonText(
                '点选常用推荐、多行粘贴网址，或从浏览器书签导入',
                'Pick starters, paste URLs/Markdown, or import bookmarks',
            ),
            tag: addonText('添加', 'Add'),
            score: 1000,
            action: () => {
                closeSpotlight()
                openQuickAddDialog()
            },
        })
        if (teleportNeedsAuth) {
            rows.push({
                id: 'onboard-auth-teleport',
                section: startSection,
                title: addonText('开启书签与标签页搜索', 'Enable tab & bookmark search'),
                subtitle: addonText(
                    '按需授权，搜索浏览器书签与已打开标签页',
                    'Grant on-demand access to tabs and bookmarks',
                ),
                tag: addonText('授权', 'Auth'),
                score: 990,
                action: () => {
                    triggerTeleportAuth()
                },
            })
        }
    } else {
        for (const tab of recentTabs.slice(0, 2)) {
            rows.push({
                id: `recent-${tab.id}`,
                section: addonText('最近标签页', 'Recent tabs'),
                title: tab.title,
                subtitle: tab.subtitle,
                tag: addonText('标签页', 'Tab'),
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
            section: quickSection,
            title: addonText('开启全屏番茄钟专注', 'Start fullscreen Pomodoro'),
            subtitle: addonText(
                '输入 focus 或 focus 45 · 自动退隐控制栏',
                'Type focus or focus 45 · hides UI controls',
            ),
            tag: addonText('专注', 'Focus'),
            score: 880,
            action: () => {
                closeSpotlight()
                document.dispatchEvent(new CustomEvent('addon-focus-command', { detail: { minutes: 25, start: true } }))
            },
        },
        {
            id: 'quick-rain-window',
            section: quickSection,
            title: rainOn
                ? addonText('关闭折射雨窗', 'Turn off rain window')
                : addonText('开启折射雨窗', 'Turn on rain window'),
            subtitle: addonText(
                'WebGL2 玻璃雨滴，跨域壁纸自动回落细雨',
                'WebGL2 raindrop refraction with 2D fallback',
            ),
            tag: addonText('雨窗', 'Rain'),
            score: 860,
            action: () => {
                closeSpotlight()
                dispatchRainToggle()
            },
        },
        {
            id: 'quick-mute',
            section: quickSection,
            title: addonText('静音 / 恢复环境音', 'Mute / resume soundscape'),
            subtitle: addonText('输入 mute · 平滑淡出或按上次预设恢复', 'Type mute · fades out or resumes last preset'),
            tag: addonText('声音', 'Audio'),
            score: 840,
            action: () => {
                closeSpotlight()
                document.dispatchEvent(new CustomEvent('addon-soundscape-command', { detail: { type: 'toggle-mute' } }))
            },
        },
        {
            id: 'quick-settings',
            section: quickSection,
            title: addonText('打开偏好设置', 'Open settings'),
            subtitle: addonText('展开 LumenTab 右侧实时预览抽屉', 'Open LumenTab side drawer'),
            tag: addonText('设置', 'Prefs'),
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
            title: addonText(`开启 ${mins} 分钟全屏番茄钟`, `Start ${mins}-min fullscreen Pomodoro`),
            subtitle: addonText(
                '自动退隐控制栏，若已开启专注伴音将平滑淡入',
                'Hides controls; fades in focus audio if enabled',
            ),
            tag: addonText('专注', 'Focus'),
            score: focusMatch ? 1000 : 900,
            action: () => {
                closeSpotlight()
                document.dispatchEvent(
                    new CustomEvent('addon-focus-command', { detail: { minutes: mins, start: true } }),
                )
                showAddonToast(addonText(`已开启 ${mins} 分钟专注`, `Started ${mins}-min focus`))
            },
        })
    }

    // > rain [off|window]
    const rainMatch = lower.match(/^rain(?:\s+(off|window))?$/)
    if (rainMatch || 'rain'.includes(lower) || '雨窗'.includes(lower) || !lower) {
        const requested = rainMatch?.[1] as 'off' | 'window' | undefined
        const variants: Array<{ mode: 'off' | 'window'; title: string; sub: string; score: number }> = requested
            ? [{
                mode: requested,
                title: addonText(`雨窗模式：${requested}`, `Rain window: ${requested}`),
                sub: addonText('切换玻璃折射雨窗', 'Toggle glass raindrop refraction'),
                score: 990,
            }]
            : [
                {
                    mode: 'window',
                    title: addonText('开启折射雨窗', 'Turn on rain window'),
                    sub: '> rain window',
                    score: 870,
                },
                { mode: 'off', title: addonText('关闭雨窗', 'Turn off rain window'), sub: '> rain off', score: 860 },
            ]
        for (const v of variants) {
            rows.push({
                id: `cmd-rain-${v.mode}`,
                title: v.title,
                subtitle: v.sub,
                tag: addonText('雨窗', 'Rain'),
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
                    title: addonText(`添加链接：${parsed.title}`, `Add link: ${parsed.title}`),
                    subtitle: parsed.url,
                    tag: addonText('添加', 'Add'),
                    score: 995,
                    action: () => {
                        closeSpotlight()
                        void quickLinks(undefined, { addLinks: [parsed] })
                        document.dispatchEvent(new CustomEvent('addon-group-command', { detail: { action: 'expand' } }))
                        showAddonToast(addonText(`已添加：${parsed.title}`, `Added: ${parsed.title}`))
                    },
                })
            }
        }
        rows.push({
            id: 'cmd-add-bulk',
            title: addonText('批量添加快速链接', 'Add / manage links'),
            subtitle: addonText('> add · 支持多行粘贴网址与导入书签', '> add · paste URLs or import bookmarks'),
            tag: addonText('添加', 'Add'),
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
                title: addonText('折叠 / 展开链接分组', 'Collapse / expand link group'),
                subtitle: addonText('> group · 零挤压隐藏当前组链接', '> group · hides active group links smoothly'),
                tag: addonText('分组', 'Group'),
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
                    title: addonText(`切换分组：${name}`, `Switch group: ${name}`),
                    subtitle: addonText('滑动胶囊切换，不挤压时钟与天气', 'Zero-squeeze sliding capsule switch'),
                    tag: addonText('分组', 'Group'),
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
        const label = addonText(preset.label, preset.labelEn)
        rows.push({
            id: `cmd-preset-${preset.id}`,
            title: addonText(`声场预设：${label}`, `Preset: ${label}`),
            subtitle: `> preset ${preset.id}`,
            tag: addonText('预设', 'Preset'),
            score,
            action: () => {
                closeSpotlight()
                document.dispatchEvent(
                    new CustomEvent('addon-soundscape-command', { detail: { type: 'preset', value: preset.id } }),
                )
                showAddonToast(addonText(`已切换声场预设：${label}`, `Preset: ${label}`))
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
            title: addonText('静音 / 恢复环境音', 'Mute / resume soundscape'),
            subtitle: addonText('mute · 淡出挂起或按上次预设恢复', 'mute · fades out or resumes last preset'),
            tag: addonText('静音', 'Mute'),
            kw: 'mute 静音 声音 关闭',
            run: () => {
                closeSpotlight()
                document.dispatchEvent(new CustomEvent('addon-soundscape-command', { detail: { type: 'toggle-mute' } }))
            },
        },
        {
            id: 'cmd-soundscape',
            title: addonText('打开声场混音面板', 'Open soundscape mixer'),
            subtitle: addonText('sound · 预设音景、雨窗模式与专注伴音', 'sound · presets, rain window & focus audio'),
            tag: addonText('声场', 'Audio'),
            kw: 'sound soundscape audio mixer 声场 混音 音景',
            run: () => {
                closeSpotlight()
                document.dispatchEvent(new CustomEvent('addon-soundscape-command', { detail: { type: 'toggle' } }))
            },
        },
        {
            id: 'cmd-notes',
            title: addonText('打开 / 隐藏悬浮笔记', 'Toggle floating notes'),
            subtitle: addonText('notes · 快速记录临时想法', 'notes · jot down quick thoughts'),
            tag: addonText('笔记', 'Notes'),
            kw: 'notes memo 笔记',
            run: () => {
                closeSpotlight()
                document.dispatchEvent(new Event('addon-notes-command'))
            },
        },
        {
            id: 'cmd-nextbg',
            title: addonText('切换下一张壁纸', 'Next wallpaper'),
            subtitle: addonText('> nextbg · 刷新背景与 OKLCH 护眼', '> nextbg · refresh background & OKLCH guard'),
            tag: addonText('壁纸', 'BG'),
            kw: 'nextbg background wallpaper 壁纸 切换',
            run: () => {
                closeSpotlight()
                void backgroundUpdate({ refresh: new Event('click') })
                showAddonToast(addonText('正在切换背景壁纸', 'Switching wallpaper'))
            },
        },
        {
            id: 'cmd-settings',
            title: addonText('打开偏好设置', 'Open settings'),
            subtitle: '> settings',
            tag: addonText('设置', 'Prefs'),
            kw: 'settings config pref 设置',
            run: () => {
                closeSpotlight()
                document.dispatchEvent(new CustomEvent('toggle-settings'))
            },
        },
        {
            id: 'cmd-dark',
            title: addonText('切换深色模式', 'Dark theme'),
            subtitle: '> dark',
            tag: addonText('主题', 'Theme'),
            kw: 'dark theme 深色 暗色',
            run: () => {
                closeSpotlight()
                darkmode('enable')
                const darkSel = document.getElementById('i_dark') as HTMLSelectElement | null
                if (darkSel) darkSel.value = 'enable'
                void storage.sync.set({ dark: 'enable' })
            },
        },
        {
            id: 'cmd-light',
            title: addonText('切换浅色模式', 'Light theme'),
            subtitle: '> light',
            tag: addonText('主题', 'Theme'),
            kw: 'light theme 浅色 亮色',
            run: () => {
                closeSpotlight()
                darkmode('disable')
                const darkSel = document.getElementById('i_dark') as HTMLSelectElement | null
                if (darkSel) darkSel.value = 'disable'
                void storage.sync.set({ dark: 'disable' })
            },
        },
        {
            id: 'cmd-system',
            title: addonText('外观跟随系统', 'Follow system theme'),
            subtitle: '> system',
            tag: addonText('主题', 'Theme'),
            kw: 'system auto 系统 自动',
            run: () => {
                closeSpotlight()
                darkmode('system')
                const darkSel = document.getElementById('i_dark') as HTMLSelectElement | null
                if (darkSel) darkSel.value = 'system'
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
        return { badge: addonText('命令', 'Cmd'), rows: buildCommandRows(trimmed) }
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
            title: addonText(
                `在 ${hit.label} 站内搜索 “${hit.searchTerm}”`,
                `Search ${hit.label} for "${hit.searchTerm}"`,
            ),
            subtitle: hit.targetUrl,
            tag: addonText('站内搜', 'Site'),
            score: 980 - i + Math.min(18, Math.round(hit.score / 80)),
            action: (newTab) => {
                recordLinkFrecency(hit.link.url)
                closeSpotlight()
                navigateUrl(hit.targetUrl, newTab || Boolean(cachedSearchbar?.newtab))
            },
        })
    }

    rows.push(...matchDirectCommands(trimmed))

    const mathVal = evaluateSafeMath(trimmed)
    if (mathVal !== null) {
        rows.push({
            id: 'math-result',
            title: `= ${mathVal}`,
            subtitle: addonText('回车复制计算结果到剪贴板', 'Press Enter to copy result'),
            tag: addonText('计算', 'Math'),
            score: 999,
            action: async () => {
                closeSpotlight()
                try {
                    await navigator.clipboard.writeText(mathVal)
                    showAddonToast(addonText(`已复制结果：${mathVal}`, `Copied: ${mathVal}`))
                } catch {
                    showAddonToast(addonText('复制失败，请手动复制', 'Copy failed — clipboard unavailable'))
                }
            },
        })
    }

    for (const tab of teleportTabs) {
        rows.push({
            id: tab.id,
            title: tab.title,
            subtitle: tab.subtitle,
            tag: addonText('标签页', 'Tab'),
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
            tag: addonText('书签', 'Bookmark'),
            score: bm.score + computeFrecencyBoost(getFrecencyEntry(cachedFrecency, bm.url)),
            action: (newTab) => {
                recordLinkFrecency(bm.url)
                closeSpotlight()
                navigateUrl(bm.url, newTab || cachedLinkNewTab)
            },
        })
    }

    for (const link of cachedLinks) {
        const hit = matchLinkWithAliases(link, trimmed)
        if (hit.matched) {
            const frecencyBoost = computeFrecencyBoost(getFrecencyEntry(cachedFrecency, link.url))
            rows.push({
                id: `link-${link._id}`,
                title: link.title || link.url,
                subtitle: link.url,
                tag: addonText('链接', 'Link'),
                score: hit.score + 30 + frecencyBoost,
                action: (newTab) => {
                    recordLinkFrecency(link.url)
                    closeSpotlight()
                    navigateUrl(link.url, newTab || cachedLinkNewTab)
                },
            })
        }
    }

    const directUrl = normalizeLinkUrl(trimmed)
    if (directUrl) {
        const inferredTitle = inferTitleFromUrl(directUrl)
        rows.push({
            id: 'direct-url',
            title: addonText(`访问 ${directUrl}`, `Open ${directUrl}`),
            subtitle: addonText('直接打开网址', 'Navigate directly'),
            tag: addonText('直达', 'URL'),
            score: 520,
            action: (newTab) => {
                closeSpotlight()
                navigateUrl(directUrl, newTab || cachedLinkNewTab)
            },
        })
        rows.push({
            id: 'bookmark-direct-url',
            title: addonText(`收藏到当前分组：${inferredTitle}`, `Save to current group: ${inferredTitle}`),
            subtitle: directUrl,
            tag: addonText('收藏', 'Save'),
            score: 510,
            action: () => {
                closeSpotlight()
                void quickLinks(undefined, { addLinks: [{ title: inferredTitle, url: directUrl }] })
                document.dispatchEvent(new CustomEvent('addon-group-command', { detail: { action: 'expand' } }))
                showAddonToast(addonText(`已添加：${inferredTitle}`, `Added: ${inferredTitle}`))
            },
        })
    }

    const fallback = resolveFallbackSearch(trimmed, cachedSearchbar)
    rows.push({
        id: 'fallback-search',
        title: fallback.title,
        subtitle: fallback.subtitle,
        tag: addonText('搜索', 'Search'),
        score: 100,
        action: (newTab) => {
            const openNewTab = newTab || Boolean(cachedSearchbar?.newtab)
            closeSpotlight()
            if (fallback.useBrowserSearch) {
                try {
                    ;(EXTENSION as typeof chrome).search.query({
                        disposition: openNewTab ? 'NEW_TAB' : 'CURRENT_TAB',
                        text: trimmed,
                    })
                    return
                } catch {
                    // Safe fallback if permission is unavailable at runtime
                }
            }
            navigateUrl(fallback.url ?? `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`, openNewTab)
        },
    })

    return {
        badge: '',
        rows: rows.sort((a, b) => b.score - a.score).slice(0, 12),
    }
}

function hashSpotHue(text: string): number {
    let hash = 0
    for (let i = 0; i < text.length; i++) {
        hash = ((hash << 5) - hash + text.charCodeAt(i)) | 0
    }
    return Math.abs(hash) % 360
}

function spotGlyphSvg(row: SpotlightRow): string {
    const id = row.id.toLowerCase()
    let body = '<path d="M12 4.5 13.7 9.3 18.5 11 13.7 12.7 12 17.5 10.3 12.7 5.5 11 10.3 9.3Z" />'
    if (id === 'math-result') {
        body = '<path d="M5.5 9h13M5.5 15h13" />'
    } else if (id === 'fallback-search') {
        body = '<circle cx="10.8" cy="10.8" r="5.2" /><path d="M14.8 14.8 19 19" />'
    } else if (
        id === 'onboard-add-links' || id === 'cmd-add' || id === 'bookmark-direct-url' || id.includes('direct-add')
    ) {
        body = '<path d="M12 6v12M6 12h12" />'
    } else if (id === 'onboard-auth-teleport') {
        body = '<path d="M7 4.8h10v14.4l-5-3.4-5 3.4Z" />'
    } else if (id.includes('focus')) {
        body = '<circle cx="12" cy="13" r="6.8" /><path d="M12 13V9.5M9.5 4h5" />'
    } else if (id.includes('rain')) {
        body = '<path d="M12 4.5s5.2 5.4 5.2 9.1a5.2 5.2 0 1 1-10.4 0C6.8 9.9 12 4.5 12 4.5Z" />'
    } else if (id.includes('mute') || id.includes('sound') || id.includes('preset')) {
        body =
            '<path d="M5 9.8h3.3l4.2-3.4v11.2l-4.2-3.4H5Z" /><path d="M16 9.2a4.1 4.1 0 0 1 0 5.6M18.6 7a7.2 7.2 0 0 1 0 10" />'
    } else if (id.includes('notes')) {
        body = '<path d="M7 4.8h7.2L17.8 8.4V19.2H7z" /><path d="M9.6 12.2h5.2M9.6 15.4h3.8" />'
    } else if (id.includes('settings')) {
        body =
            '<path d="M4.5 8h10M18 8h1.5M4.5 16H9M12.5 16h7" /><circle cx="16.2" cy="8" r="1.8" /><circle cx="10.7" cy="16" r="1.8" />'
    }
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`
}

function createRowAvatar(row: SpotlightRow): HTMLSpanElement {
    const avatar = document.createElement('span')
    avatar.className = 'addon-spot-avatar'
    avatar.setAttribute('aria-hidden', 'true')

    const isSiteRow = row.id !== 'bookmark-direct-url' && (
        row.id.startsWith('landing-link-') ||
        row.id.startsWith('link-') ||
        row.id.startsWith('recent-') ||
        row.id.startsWith('site-search-') ||
        row.id === 'direct-url' ||
        row.id.startsWith('tp-') ||
        /^https?:\/\//i.test(row.subtitle)
    )

    if (isSiteRow) {
        let host = row.title
        try {
            host = new URL(row.subtitle).hostname.replace(/^www\./, '')
        } catch {
            // Keep title fallback when subtitle is not a full URL
        }
        avatar.style.setProperty('--spot-avatar-hue', String(hashSpotHue(host)))
        const seed = row.title.trim() || host.trim() || '?'
        avatar.textContent = (Array.from(seed)[0] ?? '?').toUpperCase()
        return avatar
    }

    avatar.classList.add('is-glyph')
    avatar.innerHTML = spotGlyphSvg(row)
    return avatar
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

        btn.append(createRowAvatar(row), left, tag)
        btn.addEventListener('mouseenter', () => {
            activeIndex = i
            selectionSource = 'pointer'
            panelEl?.classList.remove('is-selection-hidden')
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

function syncStaticLabels(): void {
    panelEl?.setAttribute('aria-label', addonText('Spotlight 命令中枢', 'Spotlight command hub'))
    if (inputEl) {
        inputEl.placeholder = addonText(
            '搜网站、书签、算术，或 “bz 关键词” 站内搜…',
            'Search sites, bookmarks, math, or "gh repo"…',
        )
        inputEl.setAttribute('aria-label', addonText('Spotlight 输入', 'Spotlight input'))
    }
    if (addChipEl) addChipEl.textContent = addonText('+ 添加链接', '+ Add links')
    if (cmdChipEl) cmdChipEl.textContent = addonText('> 全部命令', '> Commands')
    if (tpAuthChipEl) tpAuthChipEl.textContent = addonText('开启书签搜', 'Enable bookmarks')
    if (kbdLegendEl) {
        kbdLegendEl.textContent = addonText(
            'Alt+Q 盲打 · ↑↓ 选 · Enter 确认',
            'Alt+Q type · ↑↓ move · Enter open',
        )
    }
}

function ensureDom(): void {
    if (panelEl) return

    panelEl = document.createElement('div')
    panelEl.id = 'addon-spotlight'
    panelEl.setAttribute('role', 'dialog')
    panelEl.setAttribute('aria-modal', 'true')
    panelEl.setAttribute('aria-label', addonText('Spotlight 命令中枢', 'Spotlight command hub'))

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
    footer.addEventListener('mouseenter', () => {
        panelEl?.classList.add('is-selection-hidden')
    })
    footer.addEventListener('mouseleave', () => {
        if (selectionSource === 'keyboard') {
            panelEl?.classList.remove('is-selection-hidden')
        }
    })
    listEl.addEventListener('mouseleave', () => {
        if (selectionSource === 'pointer') {
            panelEl?.classList.add('is-selection-hidden')
        }
    })

    const addChip = document.createElement('button')
    addChip.type = 'button'
    addChip.className = 'addon-spot-chip'
    addChip.addEventListener('click', () => {
        closeSpotlight()
        openQuickAddDialog()
    })
    addChipEl = addChip
    footer.appendChild(addChip)

    const cmdChip = document.createElement('button')
    cmdChip.type = 'button'
    cmdChip.className = 'addon-spot-chip'
    cmdChip.addEventListener('click', () => {
        if (!inputEl) return
        inputEl.value = '> '
        activeIndex = 0
        selectionSource = 'keyboard'
        panelEl?.classList.remove('is-selection-hidden')
        renderList()
        inputEl.focus({ preventScroll: true })
        const len = inputEl.value.length
        inputEl.setSelectionRange(len, len)
    })
    cmdChipEl = cmdChip
    footer.appendChild(cmdChip)

    tpAuthChipEl = document.createElement('button')
    tpAuthChipEl.type = 'button'
    tpAuthChipEl.className = 'addon-spot-chip hidden'
    tpAuthChipEl.addEventListener('click', () => {
        triggerTeleportAuth()
    })
    footer.appendChild(tpAuthChipEl)

    const kbdLegend = document.createElement('span')
    kbdLegend.className = 'addon-spot-kbd-hint'
    kbdLegendEl = kbdLegend
    footer.appendChild(kbdLegend)

    panelEl.append(head, listEl, footer)
    document.body.appendChild(panelEl)
    syncStaticLabels()

    document.addEventListener('addon-lang-changed', () => {
        syncStaticLabels()
        if (open) renderList()
    })

    document.addEventListener('addon-config-changed', () => {
        cachedFrecency = readAddonConfig().spotlight.frecency
    })

    const stepSelection = (delta: 1 | -1): void => {
        if (activeRows.length === 0) return
        if (selectionSource === 'none') {
            activeIndex = delta > 0 ? 0 : activeRows.length - 1
        } else {
            activeIndex = (activeIndex + delta + activeRows.length) % activeRows.length
        }
        selectionSource = 'keyboard'
        panelEl?.classList.remove('is-selection-hidden')
        updateActiveHighlight()
    }

    inputEl.addEventListener('input', () => {
        activeIndex = 0
        if (inputEl && inputEl.value.trim()) {
            selectionSource = 'keyboard'
            panelEl?.classList.remove('is-selection-hidden')
        } else {
            selectionSource = 'none'
            panelEl?.classList.add('is-selection-hidden')
        }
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
            stepSelection(event.shiftKey ? -1 : 1)
            return
        }
        if (event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey) {
            if (event.code === 'KeyN' && activeRows.length > 0) {
                event.preventDefault()
                stepSelection(1)
                return
            }
            if (event.code === 'KeyP' && activeRows.length > 0) {
                event.preventDefault()
                stepSelection(-1)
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
            stepSelection(1)
            return
        }
        if (event.key === 'ArrowUp' && activeRows.length > 0) {
            event.preventDefault()
            stepSelection(-1)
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
    markSpotlightOnboarded()
    if (initialQuery.trim()) {
        selectionSource = 'keyboard'
        panelEl.classList.remove('is-selection-hidden')
    } else {
        selectionSource = 'none'
        panelEl.classList.add('is-selection-hidden')
    }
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
        cachedLinkNewTab = Boolean(sync.linknewtab)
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
