import { matchesWithPinyin } from './pinyin.ts'

export interface SiteSearchPattern {
    host: string
    label: string
    template: string
    aliases?: readonly string[]
}

export const SITE_SEARCH_PATTERNS: readonly SiteSearchPattern[] = [
    { host: 'github.com', label: 'GitHub', template: 'https://github.com/search?q=%s', aliases: ['gh', 'github'] },
    { host: 'gitee.com', label: 'Gitee', template: 'https://so.gitee.com/?q=%s', aliases: ['gitee'] },
    {
        host: 'bilibili.com',
        label: '哔哩哔哩',
        template: 'https://search.bilibili.com/all?keyword=%s',
        aliases: ['bz', 'b站', 'blbl', 'bilibili', '哔哩哔哩'],
    },
    {
        host: 'youtube.com',
        label: 'YouTube',
        template: 'https://www.youtube.com/results?search_query=%s',
        aliases: ['yt', 'ytb', 'youtube', '油管'],
    },
    {
        host: 'zhihu.com',
        label: '知乎',
        template: 'https://www.zhihu.com/search?type=content&q=%s',
        aliases: ['zh', 'zhihu', '知乎'],
    },
    {
        host: 'xiaohongshu.com',
        label: '小红书',
        template: 'https://www.xiaohongshu.com/search_result?keyword=%s',
        aliases: ['xhs', 'red', '小红书'],
    },
    {
        host: 'douban.com',
        label: '豆瓣',
        template: 'https://www.douban.com/search?q=%s',
        aliases: ['db', 'douban', '豆瓣'],
    },
    { host: 'weibo.com', label: '微博', template: 'https://s.weibo.com/weibo?q=%s', aliases: ['wb', 'weibo', '微博'] },
    {
        host: 'juejin.cn',
        label: '掘金',
        template: 'https://juejin.cn/search?query=%s',
        aliases: ['jj', 'juejin', '掘金'],
    },
    {
        host: 'v2ex.com',
        label: 'V2EX',
        template: 'https://www.google.com/search?q=site%3Av2ex.com+%s',
        aliases: ['v2', 'v2ex'],
    },
    {
        host: 'developer.mozilla.org',
        label: 'MDN',
        template: 'https://developer.mozilla.org/zh-CN/search?q=%s',
        aliases: ['mdn'],
    },
    { host: 'npmjs.com', label: 'npm', template: 'https://www.npmjs.com/search?q=%s', aliases: ['npm'] },
    {
        host: 'stackoverflow.com',
        label: 'Stack Overflow',
        template: 'https://stackoverflow.com/search?q=%s',
        aliases: ['so', 'stackoverflow'],
    },
    { host: 'reddit.com', label: 'Reddit', template: 'https://www.reddit.com/search/?q=%s', aliases: ['reddit'] },
    { host: 'x.com', label: 'X', template: 'https://x.com/search?q=%s', aliases: ['x', 'twitter'] },
    { host: 'twitter.com', label: 'Twitter', template: 'https://x.com/search?q=%s' },
    {
        host: 'taobao.com',
        label: '淘宝',
        template: 'https://s.taobao.com/search?q=%s',
        aliases: ['tb', 'taobao', '淘宝'],
    },
    { host: 'jd.com', label: '京东', template: 'https://search.jd.com/Search?keyword=%s', aliases: ['jd', '京东'] },
    {
        host: 'google.com',
        label: 'Google',
        template: 'https://www.google.com/search?q=%s',
        aliases: ['gg', 'google', '谷歌'],
    },
    { host: 'bing.com', label: 'Bing', template: 'https://www.bing.com/search?q=%s', aliases: ['bing', '必应'] },
    { host: 'baidu.com', label: '百度', template: 'https://www.baidu.com/s?wd=%s', aliases: ['bd', 'baidu', '百度'] },
    { host: 'duckduckgo.com', label: 'DuckDuckGo', template: 'https://duckduckgo.com/?q=%s', aliases: ['ddg'] },
]

export function matchBuiltinSiteSearch(
    siteQuery: string,
    searchTerm: string,
): { label: string; host: string; targetUrl: string } | null {
    const q = siteQuery.trim().toLowerCase()
    const term = searchTerm.trim()
    if (!q || !term) {
        return null
    }
    const encoded = encodeURIComponent(term)
    if (q === 'wiki' || q === 'wikipedia' || q === '维基') {
        return {
            label: 'Wikipedia',
            host: 'zh.wikipedia.org',
            targetUrl: `https://zh.wikipedia.org/w/index.php?search=${encoded}`,
        }
    }
    for (const item of SITE_SEARCH_PATTERNS) {
        const bareHost = item.host.split('.')[0]
        if (item.aliases?.some((alias) => alias.toLowerCase() === q) || bareHost === q) {
            return {
                label: item.label,
                host: item.host,
                targetUrl: item.template.replace('%s', encoded),
            }
        }
    }
    return null
}

export function resolveSiteSearchTemplate(linkUrl: string): string | null {
    try {
        const host = new URL(linkUrl).hostname.toLowerCase().replace(/^www\./, '')
        if (host.endsWith('.wikipedia.org')) {
            return `https://${host}/w/index.php?search=%s`
        }
        const hit = SITE_SEARCH_PATTERNS.find((item) => host === item.host || host.endsWith(`.${item.host}`))
        return hit?.template ?? null
    } catch {
        return null
    }
}

export function getHostAliases(host: string): readonly string[] {
    if (host.endsWith('.wikipedia.org')) {
        return ['wiki', 'wikipedia', '维基']
    }
    const hit = SITE_SEARCH_PATTERNS.find((item) => host === item.host || host.endsWith(`.${item.host}`))
    return hit?.aliases ?? []
}

export function scoreUrlMatch(title: string, url: string, query: string): { matched: boolean; score: number } {
    const q = query.trim().toLowerCase()
    if (!q) {
        return { matched: false, score: 0 }
    }

    let matched = false
    let bestScore = 0
    const consider = (score: number): void => {
        matched = true
        if (score > bestScore) {
            bestScore = score
        }
    }

    const cleanTitle = title.trim()
    if (cleanTitle) {
        const titleHit = matchesWithPinyin(cleanTitle, query)
        if (titleHit.matched) {
            consider(titleHit.score)
        }
    }

    try {
        const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '')
        if (host === q) {
            consider(920)
        } else if (host.startsWith(q)) {
            consider(700)
        } else {
            const hostIdx = host.indexOf(q)
            if (hostIdx > 0) {
                consider(520 - Math.min(80, hostIdx * 8))
            }
        }

        for (const alias of getHostAliases(host)) {
            const lowerAlias = alias.toLowerCase()
            if (lowerAlias === q) {
                consider(940)
            } else if (lowerAlias.startsWith(q)) {
                consider(790)
            } else if (matchesWithPinyin(alias, query).matched) {
                consider(660)
            }
        }
    } catch {
        // Malformed URL falls through to raw substring check below
    }

    if (!matched && url.toLowerCase().includes(q)) {
        consider(440)
    }

    return { matched, score: bestScore }
}
