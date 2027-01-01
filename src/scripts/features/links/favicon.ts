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

export function getDirectFaviconUrl(rawUrl: string, refresh?: number): string {
    if (!isSafeHttpUrl(rawUrl)) {
        return ''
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
