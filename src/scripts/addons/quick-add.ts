import { quickLinks } from '../features/links/index.ts'
import { isElem, isLink } from '../features/links/helpers.ts'
import { storage } from '../storage.ts'
import { showAddonToast } from './addon-toast.ts'
import { addonText } from './addon-i18n.ts'
import { markSpotlightOnboarded } from './addon-store.ts'
import type { LinkElem } from '../../types/shared.ts'

export interface ParsedLinkInput {
    title: string
    url: string
}

const QUICK_STARTERS: ReadonlyArray<ParsedLinkInput & { titleEn: string }> = [
    { title: '哔哩哔哩', titleEn: 'Bilibili', url: 'https://www.bilibili.com/' },
    { title: 'GitHub', titleEn: 'GitHub', url: 'https://github.com/' },
    { title: '知乎', titleEn: 'Zhihu', url: 'https://www.zhihu.com/' },
    { title: 'YouTube', titleEn: 'YouTube', url: 'https://www.youtube.com/' },
    { title: 'MDN', titleEn: 'MDN', url: 'https://developer.mozilla.org/zh-CN/' },
    { title: '豆瓣', titleEn: 'Douban', url: 'https://www.douban.com/' },
    { title: 'ChatGPT', titleEn: 'ChatGPT', url: 'https://chatgpt.com/' },
    { title: '掘金', titleEn: 'Juejin', url: 'https://juejin.cn/' },
]

const KNOWN_HOST_TITLES: Record<string, string> = {
    'github.com': 'GitHub',
    'gitee.com': 'Gitee',
    'bilibili.com': '哔哩哔哩',
    'zhihu.com': '知乎',
    'youtube.com': 'YouTube',
    'xiaohongshu.com': '小红书',
    'douban.com': '豆瓣',
    'weibo.com': '微博',
    'juejin.cn': '掘金',
    'v2ex.com': 'V2EX',
    'developer.mozilla.org': 'MDN',
    'npmjs.com': 'npm',
    'stackoverflow.com': 'Stack Overflow',
    'reddit.com': 'Reddit',
    'x.com': 'X',
    'twitter.com': 'Twitter',
    'taobao.com': '淘宝',
    'jd.com': '京东',
    'google.com': 'Google',
    'bing.com': 'Bing',
    'baidu.com': '百度',
    'duckduckgo.com': 'DuckDuckGo',
}

export function normalizeLinkUrl(raw: string): string | null {
    const trimmed = raw.trim().replace(/^<|>$/g, '')
    if (!trimmed || /\s/.test(trimmed)) {
        return null
    }
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
    try {
        const parsed = new URL(candidate)
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return null
        }
        const host = parsed.hostname.toLowerCase()
        if (!host || (host !== 'localhost' && !host.includes('.'))) {
            return null
        }
        if (host !== 'localhost' && !/^[a-z0-9.-]+$/i.test(host)) {
            return null
        }
        return parsed.href
    } catch {
        return null
    }
}

export function inferTitleFromUrl(url: string): string {
    try {
        const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '')
        const known = KNOWN_HOST_TITLES[host]
        if (known) {
            return known
        }
        if (host.endsWith('.wikipedia.org')) {
            return 'Wikipedia'
        }
        const parts = host.split('.')
        const label = parts.length >= 2 ? parts[parts.length - 2] : host
        if (label.length <= 2) {
            return host
        }
        return label[0].toUpperCase() + label.slice(1)
    } catch {
        return url
    }
}

export function parseSingleLinkLine(line: string): ParsedLinkInput | null {
    const trimmed = line.trim()
    if (!trimmed) {
        return null
    }

    // 1. Markdown link: [Title](url)
    const mdMatch = trimmed.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/)
    if (mdMatch) {
        const url = normalizeLinkUrl(mdMatch[2])
        if (url) {
            const title = mdMatch[1].trim() || inferTitleFromUrl(url)
            return { title, url }
        }
    }

    // 2. Common delimiters: pipe, tab, spaced hyphen, comma
    for (const sep of ['|', '\t', ' - ', ', ']) {
        const idx = trimmed.indexOf(sep)
        if (idx === -1) {
            continue
        }
        const left = trimmed.slice(0, idx).trim()
        const right = trimmed.slice(idx + sep.length).trim()
        const rightUrl = normalizeLinkUrl(right)
        if (rightUrl) {
            return { title: left || inferTitleFromUrl(rightUrl), url: rightUrl }
        }
        const leftUrl = normalizeLinkUrl(left)
        if (leftUrl) {
            return { title: right || inferTitleFromUrl(leftUrl), url: leftUrl }
        }
    }

    // 3. Space-separated: first or last token is a URL
    const tokens = trimmed.split(/\s+/)
    if (tokens.length >= 2) {
        const lastUrl = normalizeLinkUrl(tokens[tokens.length - 1])
        if (lastUrl) {
            const title = tokens.slice(0, -1).join(' ').trim() || inferTitleFromUrl(lastUrl)
            return { title, url: lastUrl }
        }
        const firstUrl = normalizeLinkUrl(tokens[0])
        if (firstUrl) {
            const title = tokens.slice(1).join(' ').trim() || inferTitleFromUrl(firstUrl)
            return { title, url: firstUrl }
        }
    }

    // 4. Plain URL or domain
    const plainUrl = normalizeLinkUrl(trimmed)
    if (plainUrl) {
        return { title: inferTitleFromUrl(plainUrl), url: plainUrl }
    }

    return null
}

export function parseBulkLinks(text: string): ParsedLinkInput[] {
    const seen = new Set<string>()
    const results: ParsedLinkInput[] = []
    for (const line of text.split(/\r?\n/)) {
        const parsed = parseSingleLinkLine(line)
        if (!parsed || seen.has(parsed.url)) {
            continue
        }
        seen.add(parsed.url)
        results.push(parsed)
    }
    return results
}

let backdropEl: HTMLDivElement | null = null
let dialogEl: HTMLDivElement | null = null
let textareaEl: HTMLTextAreaElement | null = null
let groupRowEl: HTMLLabelElement | null = null
let groupSelectEl: HTMLSelectElement | null = null
let countEl: HTMLSpanElement | null = null
let submitBtnEl: HTMLButtonElement | null = null
let startersEl: HTMLDivElement | null = null
let savedCountEl: HTMLSpanElement | null = null
let savedListEl: HTMLDivElement | null = null
let titleEl: HTMLElement | null = null
let groupLabelEl: HTMLSpanElement | null = null
let shortcutHintEl: HTMLSpanElement | null = null
let importBtnEl: HTMLButtonElement | null = null
let savedLinks: LinkElem[] = []
let dialogOpen = false

function isImeEvent(event: KeyboardEvent): boolean {
    return Boolean(event.isComposing || event.keyCode === 229)
}

function normalizeUrlKey(raw: string): string {
    return (normalizeLinkUrl(raw) ?? raw).replace(/\/$/, '').toLowerCase()
}

function updateStarterStates(): void {
    if (!startersEl) return
    const saved = new Set(savedLinks.map((item) => normalizeUrlKey(item.url)))
    const pills = startersEl.querySelectorAll<HTMLButtonElement>('.addon-qa-starter-pill')
    pills.forEach((btn, idx) => {
        const starter = QUICK_STARTERS[idx]
        const key = normalizeUrlKey(btn.dataset.url ?? '')
        const added = saved.has(key)
        btn.classList.toggle('is-added', added)
        btn.setAttribute('aria-pressed', added ? 'true' : 'false')
        if (starter) {
            const label = addonText(starter.title, starter.titleEn)
            btn.textContent = added ? `✓ ${label}` : `+ ${label}`
        }
    })
}

function renderSavedLinks(): void {
    if (!savedCountEl || !savedListEl) return
    savedCountEl.textContent = addonText(`已保存链接（${savedLinks.length}）`, `Saved links (${savedLinks.length})`)
    savedListEl.innerHTML = ''

    if (savedLinks.length === 0) {
        const empty = document.createElement('p')
        empty.className = 'addon-qa-saved-empty'
        empty.textContent = addonText(
            '还没有链接，点上方常用推荐或粘贴网址即可快速开始',
            'No links yet — pick a starter above or paste URLs',
        )
        savedListEl.appendChild(empty)
        return
    }

    for (const link of savedLinks) {
        const row = document.createElement('div')
        row.className = 'addon-qa-saved-row'

        const info = document.createElement('div')
        info.className = 'addon-qa-saved-info'
        const name = document.createElement('span')
        name.className = 'addon-qa-saved-title'
        name.textContent = link.title || inferTitleFromUrl(link.url)
        const host = document.createElement('span')
        host.className = 'addon-qa-saved-host'
        try {
            host.textContent = new URL(link.url).hostname.replace(/^www\./, '')
        } catch {
            host.textContent = link.url
        }
        info.append(name, host)

        const delBtn = document.createElement('button')
        delBtn.type = 'button'
        delBtn.className = 'addon-qa-del'
        delBtn.textContent = '✕'
        const displayName = name.textContent || addonText('链接', 'link')
        delBtn.setAttribute('aria-label', addonText(`删除 ${displayName}`, `Delete ${displayName}`))
        delBtn.title = addonText('删除', 'Delete')
        delBtn.addEventListener('click', () => {
            if (delBtn.disabled) return
            delBtn.disabled = true
            void quickLinks(undefined, { deleteLinks: [link._id] }).then(() => {
                savedLinks = savedLinks.filter((item) => item._id !== link._id)
                renderSavedLinks()
                updateStarterStates()
                showAddonToast(addonText(`已删除：${displayName}`, `Deleted: ${displayName}`))
            }).finally(() => {
                delBtn.disabled = false
            })
        })

        row.append(info, delBtn)
        savedListEl.appendChild(row)
    }
}

function updatePreview(): ParsedLinkInput[] {
    const parsed = parseBulkLinks(textareaEl?.value ?? '')
    if (countEl) {
        countEl.textContent = parsed.length > 0
            ? addonText(`已识别 ${parsed.length} 条链接`, `${parsed.length} link(s) detected`)
            : addonText(
                '每行一条：网址 / 标题 网址 / 标题 | 网址 / [标题](网址)',
                'One per line: URL / Title URL / Title | URL / [Title](URL)',
            )
    }
    if (submitBtnEl) {
        submitBtnEl.disabled = parsed.length === 0
        submitBtnEl.textContent = parsed.length > 0
            ? addonText(`添加 ${parsed.length} 条`, `Add ${parsed.length}`)
            : addonText('添加链接', 'Add links')
    }
    return parsed
}

function syncDialogLabels(): void {
    dialogEl?.setAttribute('aria-label', addonText('批量添加快速链接', 'Add and manage links'))
    if (titleEl) titleEl.textContent = addonText('添加与管理链接', 'Add & manage links')
    if (groupLabelEl) groupLabelEl.textContent = addonText('目标分组', 'Target group')
    if (shortcutHintEl) shortcutHintEl.textContent = addonText('Ctrl+Enter 提交', 'Ctrl+Enter to add')
    if (importBtnEl) importBtnEl.textContent = addonText('从浏览器书签导入', 'Import bookmarks')
    updatePreview()
    renderSavedLinks()
    updateStarterStates()
}

async function submitQuickAdd(): Promise<void> {
    const items = updatePreview()
    if (items.length === 0) {
        return
    }
    const group = groupRowEl && !groupRowEl.hidden ? groupSelectEl?.value || undefined : undefined
    const payload = items.map((item) => group ? { ...item, group } : item)
    markSpotlightOnboarded()
    closeQuickAddDialog()
    await quickLinks(undefined, { addLinks: payload })
    document.dispatchEvent(new CustomEvent('addon-group-command', { detail: { action: 'expand' } }))
    const sync = await storage.sync.get('quicklinks')
    showAddonToast(
        sync.quicklinks ? addonText(`已添加 ${items.length} 个链接`, `Added ${items.length} link(s)`) : addonText(
            `已添加 ${items.length} 个链接（可在 Spotlight 直接首拼搜索）`,
            `Added ${items.length} link(s) — searchable in Spotlight`,
        ),
    )
}

function ensureDom(): void {
    if (dialogEl) {
        return
    }

    backdropEl = document.createElement('div')
    backdropEl.id = 'addon-quick-add-backdrop'
    backdropEl.addEventListener('pointerdown', (event) => {
        const gear = document.getElementById('show-settings')
        const gearRect = gear?.getBoundingClientRect()
        const hitGear = Boolean(
            gearRect &&
                event.clientX >= gearRect.left &&
                event.clientX <= gearRect.right &&
                event.clientY >= gearRect.top &&
                event.clientY <= gearRect.bottom,
        )
        if (hitGear) {
            event.preventDefault()
            event.stopPropagation()
            closeQuickAddDialog()
            // Absorb the trailing click on #show-settings so the drawer does not immediately toggle back shut
            const swallowClick = (clickEvent: MouseEvent): void => {
                if (gear && clickEvent.target instanceof Node && gear.contains(clickEvent.target)) {
                    clickEvent.preventDefault()
                    clickEvent.stopImmediatePropagation()
                }
                document.removeEventListener('click', swallowClick, true)
                globalThis.clearTimeout(cleanupTimer)
            }
            const cleanupTimer = globalThis.setTimeout(() => {
                document.removeEventListener('click', swallowClick, true)
            }, 400)
            document.addEventListener('click', swallowClick, true)
            if (!document.getElementById('settings')?.classList.contains('shown')) {
                document.dispatchEvent(new CustomEvent('toggle-settings'))
            }
            return
        }
        closeQuickAddDialog()
    })

    dialogEl = document.createElement('div')
    dialogEl.id = 'addon-quick-add'
    dialogEl.setAttribute('role', 'dialog')
    dialogEl.setAttribute('aria-modal', 'true')
    dialogEl.setAttribute('aria-label', '批量添加快速链接')

    const header = document.createElement('div')
    header.className = 'addon-qa-head'
    const title = document.createElement('strong')
    titleEl = title
    title.textContent = addonText('添加与管理链接', 'Add & manage links')
    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.className = 'addon-qa-close'
    closeBtn.textContent = 'ESC'
    closeBtn.setAttribute('aria-label', '关闭')
    closeBtn.addEventListener('click', () => {
        closeQuickAddDialog()
    })
    header.append(title, closeBtn)

    startersEl = document.createElement('div')
    startersEl.className = 'addon-qa-starters'
    startersEl.setAttribute('role', 'group')
    startersEl.setAttribute('aria-label', '常用推荐网站')
    for (const starter of QUICK_STARTERS) {
        const pill = document.createElement('button')
        pill.type = 'button'
        pill.className = 'addon-qa-starter-pill'
        pill.dataset.url = starter.url
        const label = addonText(starter.title, starter.titleEn)
        pill.textContent = `+ ${label}`
        pill.addEventListener('click', () => {
            if (pill.disabled) return
            const key = normalizeUrlKey(starter.url)
            const displayTitle = addonText(starter.title, starter.titleEn)
            const hasSaved = savedLinks.some((item) => normalizeUrlKey(item.url) === key)
            if (hasSaved) {
                showAddonToast(addonText(`已添加：${displayTitle}`, `Already added: ${displayTitle}`))
                return
            }
            pill.disabled = true
            const group = groupRowEl && !groupRowEl.hidden ? groupSelectEl?.value || undefined : undefined
            const item = group
                ? { title: displayTitle, url: starter.url, group }
                : { title: displayTitle, url: starter.url }
            markSpotlightOnboarded()
            void quickLinks(undefined, { addLinks: [item] }).then(async () => {
                document.dispatchEvent(new CustomEvent('addon-group-command', { detail: { action: 'expand' } }))
                const sync = await storage.sync.get()
                savedLinks = Object.values(sync).filter((val): val is LinkElem => isLink(val) && isElem(val))
                renderSavedLinks()
                updateStarterStates()
                showAddonToast(addonText(`已添加：${displayTitle}`, `Added: ${displayTitle}`))
            }).finally(() => {
                pill.disabled = false
            })
        })
        startersEl.appendChild(pill)
    }

    groupRowEl = document.createElement('label')
    groupRowEl.className = 'addon-qa-group'
    const groupLabel = document.createElement('span')
    groupLabelEl = groupLabel
    groupLabel.textContent = addonText('目标分组', 'Target group')
    groupSelectEl = document.createElement('select')
    groupSelectEl.id = 'addon-qa-group'
    groupRowEl.append(groupLabel, groupSelectEl)

    textareaEl = document.createElement('textarea')
    textareaEl.id = 'addon-qa-input'
    textareaEl.rows = 6
    textareaEl.spellcheck = false
    textareaEl.placeholder = [
        'github.com',
        '哔哩哔哩 https://www.bilibili.com',
        'MDN | https://developer.mozilla.org/zh-CN/',
        '[知乎](https://www.zhihu.com)',
    ].join('\n')
    textareaEl.addEventListener('input', () => {
        updatePreview()
    })
    textareaEl.addEventListener('keydown', (event: KeyboardEvent) => {
        if (isImeEvent(event)) {
            return
        }
        if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            closeQuickAddDialog()
            return
        }
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
            event.preventDefault()
            void submitQuickAdd()
        }
    })

    const meta = document.createElement('div')
    meta.className = 'addon-qa-meta'
    countEl = document.createElement('span')
    countEl.className = 'addon-qa-count'
    const shortcutHint = document.createElement('span')
    shortcutHint.className = 'addon-qa-kbd'
    shortcutHintEl = shortcutHint
    shortcutHint.textContent = addonText('Ctrl+Enter 提交', 'Ctrl+Enter to add')
    meta.append(countEl, shortcutHint)

    const actions = document.createElement('div')
    actions.className = 'addon-qa-actions'
    const importBtn = document.createElement('button')
    importBtn.type = 'button'
    importBtn.className = 'addon-qa-secondary'
    importBtnEl = importBtn
    importBtn.textContent = addonText('从浏览器书签导入', 'Import bookmarks')
    importBtn.addEventListener('click', () => {
        void import('../features/links/bookmarks.ts').then(async (mod) => {
            const ok = await mod.linksImport()
            if (ok) {
                closeQuickAddDialog()
            } else {
                showAddonToast(
                    addonText('未授予书签权限，无法导入浏览器书签', 'Bookmarks permission denied'),
                )
            }
        })
    })
    submitBtnEl = document.createElement('button')
    submitBtnEl.type = 'button'
    submitBtnEl.className = 'addon-qa-primary'
    submitBtnEl.addEventListener('click', () => {
        void submitQuickAdd()
    })
    actions.append(importBtn, submitBtnEl)

    const savedSection = document.createElement('div')
    savedSection.className = 'addon-qa-saved'
    const savedHead = document.createElement('div')
    savedHead.className = 'addon-qa-saved-head'
    savedCountEl = document.createElement('span')
    savedCountEl.textContent = '已保存链接（0）'
    savedHead.appendChild(savedCountEl)
    savedListEl = document.createElement('div')
    savedListEl.className = 'addon-qa-saved-list'
    savedSection.append(savedHead, savedListEl)

    dialogEl.append(header, startersEl, groupRowEl, textareaEl, meta, actions, savedSection)
    document.body.append(backdropEl, dialogEl)
    document.addEventListener('addon-lang-changed', () => {
        syncDialogLabels()
    })
}

export function openQuickAddDialog(initialText = ''): void {
    ensureDom()
    if (!backdropEl || !dialogEl || !textareaEl || !groupRowEl || !groupSelectEl) {
        return
    }

    dialogOpen = true
    document.dispatchEvent(new Event('addon-overlay-open'))
    document.body.classList.add('addon-quick-add-open')
    backdropEl.classList.add('is-open')
    dialogEl.classList.add('is-open')
    textareaEl.value = initialText
    syncDialogLabels()

    void storage.sync.get().then((sync) => {
        if (!groupRowEl || !groupSelectEl) {
            return
        }
        const synced = new Set(sync.linkgroups?.synced ?? [])
        const editable = (sync.linkgroups?.groups ?? []).filter((g) => !synced.has(g))
        groupSelectEl.innerHTML = ''
        if (!sync.linkgroups?.on || editable.length <= 1) {
            groupRowEl.hidden = true
            return
        }
        groupRowEl.hidden = false
        for (const name of editable) {
            const option = document.createElement('option')
            option.value = name
            option.textContent = name === 'default' ? '默认分组' : name
            groupSelectEl.appendChild(option)
        }
        const preferred = editable.includes(sync.linkgroups.selected) ? sync.linkgroups.selected : editable[0]
        groupSelectEl.value = preferred
    })

    void storage.sync.get().then((sync) => {
        savedLinks = Object.values(sync).filter((val): val is LinkElem => isLink(val) && isElem(val))
        renderSavedLinks()
        updateStarterStates()
    })

    requestAnimationFrame(() => {
        textareaEl?.focus()
        const len = textareaEl?.value.length ?? 0
        textareaEl?.setSelectionRange(len, len)
    })
}

export function closeQuickAddDialog(): void {
    if (!dialogOpen) {
        return
    }
    dialogOpen = false
    document.body.classList.remove('addon-quick-add-open')
    backdropEl?.classList.remove('is-open')
    dialogEl?.classList.remove('is-open')
    textareaEl?.blur()
}
