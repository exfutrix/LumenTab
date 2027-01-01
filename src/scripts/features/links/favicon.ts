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
