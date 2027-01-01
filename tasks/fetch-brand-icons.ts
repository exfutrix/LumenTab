// Dev-time helper: downloads each site's own public icon into src/assets/brands/.
// Run manually: deno run --allow-net --allow-write tasks/fetch-brand-icons.ts
// Output is committed; the extension itself never fetches from these at runtime.

const SITES: Record<string, string> = {
    'chatgpt': 'https://chatgpt.com/',
    'gemini': 'https://gemini.google.com/',
    'claude': 'https://claude.ai/',
    'grok': 'https://grok.com/',
    'deepseek': 'https://chat.deepseek.com/',
    'perplexity': 'https://www.perplexity.ai/',
    'kimi': 'https://www.kimi.com/',
    'doubao': 'https://www.doubao.com/',
    'qwen': 'https://chat.qwen.ai/',
    'yuanbao': 'https://yuanbao.tencent.com/',
    'chatglm': 'https://chatglm.cn/',
    'copilot': 'https://copilot.microsoft.com/',
    'github': 'https://github.com/',
    'youtube': 'https://www.youtube.com/',
    'bilibili': 'https://www.bilibili.com/',
    'google': 'https://www.google.com/',
    'baidu': 'https://www.baidu.com/',
    'zhihu': 'https://www.zhihu.com/',
    'wikipedia': 'https://www.wikipedia.org/',
    'x': 'https://x.com/',
    'reddit': 'https://www.reddit.com/',
    'notion': 'https://www.notion.so/',
    'figma': 'https://www.figma.com/',
    'stackoverflow': 'https://stackoverflow.com/',
    'weibo': 'https://weibo.com/',
    'taobao': 'https://www.taobao.com/',
    'netflix': 'https://www.netflix.com/',
    'twitch': 'https://www.twitch.tv/',
    'linkedin': 'https://www.linkedin.com/',
    'huggingface': 'https://huggingface.co/',
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36'

async function get(url: string): Promise<Response | undefined> {
    try {
        const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(12000) })
        return res.ok ? res : undefined
    } catch {
        return undefined
    }
}

function candidates(html: string, base: string): string[] {
    const found: { url: string; score: number }[] = []
    for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
        const rel = /rel=["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase() ?? ''
        const href = /href=["']([^"']+)["']/i.exec(tag)?.[1]
        if (!href || !rel.includes('icon')) continue
        const size = Number(/sizes=["'](\d+)x\d+["']/i.exec(tag)?.[1] ?? 0)
        const score = (rel.includes('apple-touch') ? 1000 : 0) + (size >= 64 && size <= 256 ? size : 0)
        try {
            found.push({ url: new URL(href, base).href, score })
        } catch { /* skip */ }
    }
    found.sort((a, b) => b.score - a.score)
    return [...found.map((f) => f.url), new URL('/apple-touch-icon.png', base).href, new URL('/favicon.ico', base).href]
}

const EXT: Record<string, string> = {
    'image/png': 'png',
    'image/svg+xml': 'svg',
    'image/x-icon': 'ico',
    'image/vnd.microsoft.icon': 'ico',
    'image/webp': 'webp',
    'image/jpeg': 'jpg',
}

await Deno.mkdir('src/assets/brands', { recursive: true })
const ok: string[] = []
const failed: string[] = []

for (const [key, site] of Object.entries(SITES)) {
    const page = await get(site)
    const html = page ? await page.text() : ''
    let saved = false
    for (const url of candidates(html, page?.url ?? site)) {
        const res = await get(url)
        if (!res) continue
        const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
        const ext = EXT[type] ?? (url.endsWith('.ico') ? 'ico' : '')
        if (!ext) continue
        const bytes = new Uint8Array(await res.arrayBuffer())
        if (bytes.length < 100 || bytes.length > 60_000) continue
        await Deno.writeFile(`src/assets/brands/${key}.${ext}`, bytes)
        ok.push(`${key}.${ext} (${bytes.length}B) <- ${url}`)
        saved = true
        break
    }
    if (!saved) failed.push(key)
}

console.log(ok.join('\n'))
console.log('FAILED:', failed.join(', ') || 'none')
