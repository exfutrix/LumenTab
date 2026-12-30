import { EXTENSION, PLATFORM } from '../defaults.ts'

export interface TeleportPermissionState {
    supported: boolean
    tabs: boolean
    bookmarks: boolean
    allGranted: boolean
}

export interface TeleportResultItem {
    id: string
    kind: 'open-tab' | 'bookmark'
    title: string
    subtitle: string
    url: string
    tabId?: number
    windowId?: number
    score: number
}

const EMPTY_PERM: TeleportPermissionState = {
    supported: false,
    tabs: false,
    bookmarks: false,
    allGranted: false,
}

function getPermissionsApi(): typeof chrome.permissions | undefined {
    if (PLATFORM === 'online' || !EXTENSION) return undefined
    const perms = (EXTENSION as typeof chrome).permissions
    return typeof perms?.contains === 'function' ? perms : undefined
}

export async function getTeleportPermissionState(): Promise<TeleportPermissionState> {
    const perms = getPermissionsApi()
    if (!perms) return { ...EMPTY_PERM }
    try {
        const [tabs, bookmarks] = await Promise.all([
            perms.contains({ permissions: ['tabs'] }),
            perms.contains({ permissions: ['bookmarks'] }),
        ])
        return {
            supported: true,
            tabs: Boolean(tabs),
            bookmarks: Boolean(bookmarks),
            allGranted: Boolean(tabs && bookmarks),
        }
    } catch {
        return { ...EMPTY_PERM }
    }
}

export async function requestTeleportPermissions(): Promise<TeleportPermissionState> {
    const perms = getPermissionsApi()
    if (!perms || typeof perms.request !== 'function') {
        return { ...EMPTY_PERM }
    }
    try {
        await perms.request({ permissions: ['tabs', 'bookmarks'] })
    } catch {
        // User declined or restricted context
    }
    return await getTeleportPermissionState()
}

export async function searchBrowserTeleport(
    rawQuery: string,
    permOverride?: TeleportPermissionState,
): Promise<{
    tabs: TeleportResultItem[]
    bookmarks: TeleportResultItem[]
    perm: TeleportPermissionState
}> {
    const q = rawQuery.trim()
    if (!q || q.startsWith('>') || q.startsWith('@') || PLATFORM === 'online' || !EXTENSION) {
        return { tabs: [], bookmarks: [], perm: permOverride ?? { ...EMPTY_PERM } }
    }

    const qLower = q.toLowerCase()
    const perm = permOverride ?? (await getTeleportPermissionState())
    const ext = EXTENSION as typeof chrome

    const tabsTask: Promise<TeleportResultItem[]> = perm.tabs && typeof ext.tabs?.query === 'function'
        ? Promise.all([
            ext.tabs.getCurrent?.().catch(() => undefined) ?? Promise.resolve(undefined),
            ext.tabs.query({}),
        ])
            .then(([currentTab, allTabs]) => {
                const hits: TeleportResultItem[] = []
                for (const tab of allTabs) {
                    if (
                        typeof tab.id !== 'number' ||
                        tab.id === currentTab?.id ||
                        typeof tab.url !== 'string' ||
                        (!tab.url.startsWith('https://') && !tab.url.startsWith('http://'))
                    ) {
                        continue
                    }
                    const title = (tab.title || tab.url).trim()
                    if (title.toLowerCase().includes(qLower) || tab.url.toLowerCase().includes(qLower)) {
                        hits.push({
                            id: `tp-tab-${tab.id}`,
                            kind: 'open-tab',
                            title,
                            subtitle: tab.url,
                            url: tab.url,
                            tabId: tab.id,
                            windowId: tab.windowId,
                            score: 960,
                        })
                    }
                    if (hits.length >= 4) break
                }
                return hits
            })
            .catch(() => [])
        : Promise.resolve([])

    const bookmarksTask: Promise<TeleportResultItem[]> = perm.bookmarks && typeof ext.bookmarks?.search === 'function'
        ? ext.bookmarks
            .search(q)
            .then((nodes) => {
                const hits: TeleportResultItem[] = []
                for (const node of nodes) {
                    if (!node.url || (!node.url.startsWith('https://') && !node.url.startsWith('http://'))) {
                        continue
                    }
                    hits.push({
                        id: `tp-bm-${node.id}`,
                        kind: 'bookmark',
                        title: (node.title || node.url).trim(),
                        subtitle: node.url,
                        url: node.url,
                        score: 910,
                    })
                    if (hits.length >= 6) break
                }
                return hits
            })
            .catch(() => [])
        : Promise.resolve([])

    const [tabs, rawBookmarks] = await Promise.all([tabsTask, bookmarksTask])
    const tabUrls = new Set(tabs.map((t) => t.url.replace(/\/+$/, '').toLowerCase()))
    const bookmarks = rawBookmarks
        .filter((b) => !tabUrls.has(b.url.replace(/\/+$/, '').toLowerCase()))
        .slice(0, 4)

    return { tabs, bookmarks, perm }
}

export async function listRecentOpenTabs(limit = 4): Promise<TeleportResultItem[]> {
    if (PLATFORM === 'online' || !EXTENSION) return []
    const perm = await getTeleportPermissionState()
    if (!perm.tabs) return []
    const ext = EXTENSION as typeof chrome
    if (typeof ext.tabs?.query !== 'function') return []
    try {
        const [currentTab, allTabs] = await Promise.all([
            ext.tabs.getCurrent?.().catch(() => undefined) ?? Promise.resolve(undefined),
            ext.tabs.query({}),
        ])
        const items: TeleportResultItem[] = []
        for (const tab of allTabs) {
            if (
                typeof tab.id !== 'number' ||
                tab.id === currentTab?.id ||
                typeof tab.url !== 'string' ||
                (!tab.url.startsWith('https://') && !tab.url.startsWith('http://'))
            ) {
                continue
            }
            items.push({
                id: `tp-tab-${tab.id}`,
                kind: 'open-tab',
                title: (tab.title || tab.url).trim(),
                subtitle: tab.url,
                url: tab.url,
                tabId: tab.id,
                windowId: tab.windowId,
                score: 480,
            })
            if (items.length >= limit) break
        }
        return items
    } catch {
        return []
    }
}

export async function teleportToTab(tabId: number, windowId?: number): Promise<void> {
    if (PLATFORM === 'online' || !EXTENSION) return
    const ext = EXTENSION as typeof chrome
    try {
        await ext.tabs.update(tabId, { active: true })
        if (windowId !== undefined && typeof ext.windows?.update === 'function') {
            await ext.windows.update(windowId, { focused: true })
        }
    } catch {
        // Tab may already be closed
    }
}
