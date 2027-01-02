import { isSafeHttpUrl } from '../../shared/generic.ts'

const MONOGRAM_PALETTE = [
    '#3b82f6',
    '#6366f1',
    '#8b5cf6',
    '#ec4899',
    '#0ea5e9',
    '#14b8a6',
    '#10b981',
    '#f59e0b',
    '#f97316',
    '#ef4444',
] as const

// hostname suffix -> bundled file in src/assets/brands (filled by tasks/fetch-brand-icons.ts)
export const BUNDLED_BRAND_ICONS: Record<string, string> = {
    'chatgpt.com': 'chatgpt.png',
    'openai.com': 'chatgpt.png',
    'gemini.google.com': 'gemini.svg',
    'claude.ai': 'claude.png',
    'grok.com': 'grok.png',
    'deepseek.com': 'deepseek.png',
    'perplexity.ai': 'perplexity.png',
    'kimi.com': 'kimi.png',
    'kimi.ai': 'kimi.png',
    'moonshot.cn': 'kimi.png',
    'doubao.com': 'doubao.png',
    'yuanbao.tencent.com': 'yuanbao.png',
    'chatglm.cn': 'chatglm.ico',
    'copilot.microsoft.com': 'copilot.ico',
    'github.com': 'github.png',
    'youtube.com': 'youtube.png',
    'bilibili.com': 'bilibili.png',
    'translate.google.com': 'translate.ico',
    'google.com': 'google.ico',
    'baidu.com': 'baidu.png',
    'zhihu.com': 'zhihu.png',
    'wikipedia.org': 'wikipedia.png',
    'x.com': 'x.png',
    'twitter.com': 'x.png',
    'reddit.com': 'reddit.png',
    'notion.so': 'notion.png',
    'figma.com': 'figma.png',
    'stackoverflow.com': 'stackoverflow.png',
    'weibo.com': 'weibo.ico',
    'taobao.com': 'taobao.png',
    'netflix.com': 'netflix.png',
    'twitch.tv': 'twitch.png',
    'linkedin.com': 'linkedin.ico',
    'huggingface.co': 'huggingface.svg',
}

// Brand icons that must not leak onto sibling subdomains (maps.google.com is not the search G)
const EXACT_ONLY = new Set(['google.com'])

export function getBundledIconUrl(rawUrl: string, files: Record<string, string> = BUNDLED_BRAND_ICONS): string {
    try {
        const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '')
        // longest suffix wins so gemini.google.com beats google.com
        const keys = Object.keys(files).sort((a, b) => b.length - a.length)
        const hit = keys.find((k) => host === k || (!EXACT_ONLY.has(k) && host.endsWith(`.${k}`)))
        return hit && files[hit] ? `src/assets/brands/${files[hit]}` : ''
    } catch {
        return ''
    }
}

/** Second-chance icon when /favicon.ico fails: the site's apple-touch-icon (same origin, no extra permission). */
export function getAppleTouchFallback(faviconUrl: string): string {
    const match = /^(https?:\/\/[^/]+)\/favicon\.ico(\?.*)?$/i.exec(faviconUrl)
    return match ? `${match[1]}/apple-touch-icon.png` : ''
}

const DDG_CACHE_KEY = 'lumentab-favicon-ddg-cache-v1'
const DDG_CACHE_MAX = 300
const DDG_FAIL_TTL_MS = 24 * 60 * 60 * 1000

type DdgCacheMap = Record<string, number>

function readDdgFailCache(): DdgCacheMap {
    try {
        const raw = localStorage.getItem(DDG_CACHE_KEY)
        if (!raw) return {}
        const parsed = JSON.parse(raw)
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
        const now = Date.now()
        const clean: DdgCacheMap = {}
        for (const [host, ts] of Object.entries(parsed)) {
            if (typeof ts === 'number' && Number.isFinite(ts) && now - ts < DDG_FAIL_TTL_MS) {
                clean[host] = ts
            }
        }
        return clean
    } catch {
        return {}
    }
}

function writeDdgFailCache(cache: DdgCacheMap): void {
    try {
        const entries = Object.entries(cache)
            .sort((a, b) => b[1] - a[1])
            .slice(0, DDG_CACHE_MAX)
        const trimmed: DdgCacheMap = {}
        for (const [host, ts] of entries) {
            trimmed[host] = ts
        }
        localStorage.setItem(DDG_CACHE_KEY, JSON.stringify(trimmed))
    } catch {
        // Ignore private-mode storage errors
    }
}

function extractHost(rawUrl: string): string {
    try {
        return new URL(rawUrl).hostname.toLowerCase()
    } catch {
        return ''
    }
}

export function isDdgHostNegativelyCached(rawUrl: string): boolean {
    const host = extractHost(rawUrl)
    if (!host) return false
    const cache = readDdgFailCache()
    return host in cache
}

export function markDdgHostFailed(rawUrl: string): void {
    const host = extractHost(rawUrl)
    if (!host) return
    const cache = readDdgFailCache()
    cache[host] = Date.now()
    writeDdgFailCache(cache)
}

export function clearDdgHostFailure(rawUrl: string): void {
    const host = extractHost(rawUrl)
    if (!host) return
    const cache = readDdgFailCache()
    if (host in cache) {
        delete cache[host]
        writeDdgFailCache(cache)
    }
}

/** Hostname-only DuckDuckGo favicon URL (never sends pathname or query string). */
export function getDuckDuckGoFaviconUrl(rawUrl: string): string {
    if (!isSafeHttpUrl(rawUrl)) {
        return ''
    }
    const host = extractHost(rawUrl)
    if (!host) {
        return ''
    }
    return `https://icons.duckduckgo.com/ip3/${encodeURIComponent(host)}.ico`
}

export function getDirectFaviconUrl(rawUrl: string, refresh?: number): string {
    if (!isSafeHttpUrl(rawUrl)) {
        return ''
    }
    const bundled = getBundledIconUrl(rawUrl)
    if (bundled) {
        return bundled
    }
    try {
        const parsed = new URL(rawUrl)
        const base = `${parsed.origin}/favicon.ico`
        return refresh ? `${base}?r=${refresh}` : base
    } catch {
        return ''
    }
}

/**
 * Single shared favicon candidate list:
 * - Always prefers bundled local brand icons first (0 network).
 * - When onlineEnhance is ON and host isn't negatively cached, tries DuckDuckGo first.
 * - Falls back through same-origin /favicon.ico and /apple-touch-icon.png.
 */
export function buildFaviconCandidates(rawUrl: string, onlineEnhance: boolean, refresh?: number): string[] {
    if (!isSafeHttpUrl(rawUrl)) {
        return []
    }
    const bundled = getBundledIconUrl(rawUrl)
    if (bundled) {
        return [bundled]
    }
    const list: string[] = []
    if (onlineEnhance && !isDdgHostNegativelyCached(rawUrl)) {
        const ddg = getDuckDuckGoFaviconUrl(rawUrl)
        if (ddg) list.push(ddg)
    }
    try {
        const parsed = new URL(rawUrl)
        const directBase = `${parsed.origin}/favicon.ico`
        list.push(refresh ? `${directBase}?r=${refresh}` : directBase)
        list.push(`${parsed.origin}/apple-touch-icon.png`)
    } catch {
        // Ignore invalid URL
    }
    return [...new Set(list)]
}

let nextIconLoadToken = 0
const ICON_PROBE_TIMEOUT_MS = 2500

function setIconLoadingState(img: HTMLImageElement, loading: boolean): void {
    img.classList.toggle('is-icon-loading', loading)
    img.closest('.link-icon')?.classList.toggle('is-icon-loading', loading)
}

export function loadFaviconWithFallback(
    img: HTMLImageElement,
    rawUrl: string,
    title: string,
    options: { onlineEnhance: boolean; online?: boolean; refresh?: number },
): void {
    const token = String(++nextIconLoadToken)
    img.dataset.iconLoadId = token
    const fallbackSvg = createMonogramSvgDataUri(title, rawUrl)
    const candidates = buildFaviconCandidates(rawUrl, options.onlineEnhance, options.refresh)
    const isOnline = options.online ?? navigator.onLine

    const commit = (src: string): void => {
        if (img.dataset.iconLoadId !== token) {
            return
        }
        img.onload = null
        img.onerror = null
        img.src = src
        setIconLoadingState(img, false)
    }

    if (candidates.length === 0) {
        commit(fallbackSvg)
        return
    }

    const first = candidates[0]
    const isRemote = /^https?:\/\//i.test(first)
    if (!isRemote) {
        commit(first)
        return
    }
    if (!isOnline) {
        commit(fallbackSvg)
        return
    }

    // Keep already-visible icons painted while probing new candidates on refresh/toggle
    const hasLoadedImage = img.complete && img.naturalWidth > 0 && Boolean(img.getAttribute('src'))
    if (!hasLoadedImage) {
        setIconLoadingState(img, true)
    }

    let index = 0
    const tryNext = (): void => {
        if (img.dataset.iconLoadId !== token) {
            return
        }
        if (index >= candidates.length) {
            commit(fallbackSvg)
            return
        }
        const candidate = candidates[index++]
        const isDdg = candidate.startsWith('https://icons.duckduckgo.com/')
        const probe = new Image()
        let settled = false
        const timer = globalThis.setTimeout(() => {
            if (settled) return
            settled = true
            probe.onload = null
            probe.onerror = null
            if (isDdg) {
                markDdgHostFailed(rawUrl)
            }
            tryNext()
        }, ICON_PROBE_TIMEOUT_MS)

        probe.onload = () => {
            if (settled) return
            settled = true
            globalThis.clearTimeout(timer)
            if (img.dataset.iconLoadId !== token) {
                return
            }
            if (probe.naturalWidth > 0) {
                if (isDdg) {
                    clearDdgHostFailure(rawUrl)
                }
                commit(candidate)
                return
            }
            if (isDdg) {
                markDdgHostFailed(rawUrl)
            }
            tryNext()
        }

        probe.onerror = () => {
            if (settled) return
            settled = true
            globalThis.clearTimeout(timer)
            if (isDdg) {
                markDdgHostFailed(rawUrl)
            }
            tryNext()
        }

        probe.src = candidate
    }

    tryNext()
}

function hashSeed(str: string): number {
    let hash = 0
    for (let i = 0; i < str.length; i++) {
        hash = (hash * 31 + str.charCodeAt(i)) >>> 0
    }
    return hash
}

function escapeXml(text: string): string {
    return text
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&apos;')
}

function pickMonogramChar(title: string, rawUrl: string): string {
    const cleanTitle = title.trim()
    if (cleanTitle) {
        return Array.from(cleanTitle)[0].toUpperCase()
    }
    try {
        const host = new URL(rawUrl).hostname.replace(/^www\./i, '')
        if (host) {
            return Array.from(host)[0].toUpperCase()
        }
    } catch {
        // ignore invalid URL
    }
    return '•'
}

export function createMonogramSvgDataUri(title: string, rawUrl: string): string {
    let hostKey = rawUrl
    try {
        hostKey = new URL(rawUrl).hostname.replace(/^www\./i, '') || rawUrl
    } catch {
        // keep rawUrl as seed
    }
    const bg = MONOGRAM_PALETTE[hashSeed(`${hostKey}|${title}`) % MONOGRAM_PALETTE.length]
    const ch = escapeXml(pickMonogramChar(title, rawUrl))
    const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${bg}"/><text x="50%" y="52%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="30" font-weight="600">${ch}</text></svg>`
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}
