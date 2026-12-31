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

type QaTab = 'add' | 'saved'

let backdropEl: HTMLDivElement | null = null
let dialogEl: HTMLDivElement | null = null
let titleEl: HTMLElement | null = null
let closeBtnEl: HTMLButtonElement | null = null
let tabsEl: HTMLDivElement | null = null
let tabCapsuleEl: HTMLSpanElement | null = null
let tabAddBtnEl: HTMLButtonElement | null = null
let tabSavedBtnEl: HTMLButtonElement | null = null
let addPanelEl: HTMLDivElement | null = null
let savedPanelEl: HTMLDivElement | null = null

let groupRowEl: HTMLLabelElement | null = null
let groupLabelEl: HTMLSpanElement | null = null
let groupSelectEl: HTMLSelectElement | null = null

let singleWrapEl: HTMLDivElement | null = null
let singleInputEl: HTMLInputElement | null = null
let singleSubmitBtnEl: HTMLButtonElement | null = null
let bulkWrapEl: HTMLDivElement | null = null
let textareaEl: HTMLTextAreaElement | null = null
let countEl: HTMLSpanElement | null = null
let shortcutHintEl: HTMLSpanElement | null = null
let submitBtnEl: HTMLButtonElement | null = null
let modeToggleBtnEl: HTMLButtonElement | null = null

let startersLabelEl: HTMLSpanElement | null = null
let startersEl: HTMLDivElement | null = null
let importBtnEl: HTMLButtonElement | null = null

let filterWrapEl: HTMLDivElement | null = null
let filterInputEl: HTMLInputElement | null = null
let savedListEl: HTMLDivElement | null = null

let savedLinks: LinkElem[] = []
let activeTab: QaTab = 'add'
let bulkMode = false
let filterQuery = ''
let editingId: string | null = null
let dialogOpen = false

function isImeEvent(event: KeyboardEvent): boolean {
    return Boolean(event.isComposing || event.keyCode === 229)
}

function normalizeUrlKey(raw: string): string {
    return (normalizeLinkUrl(raw) ?? raw).replace(/\/$/, '').toLowerCase()
}

function hashHue(text: string): number {
    let hash = 0
    for (let i = 0; i < text.length; i++) {
        hash = ((hash << 5) - hash + text.charCodeAt(i)) | 0
    }
    return Math.abs(hash) % 360
}

function getHostnameLabel(url: string): string {
    try {
        return new URL(url).hostname.replace(/^www\./, '')
    } catch {
        return url
    }
}

function avatarChar(title: string, host: string): string {
    const src = title.trim() || host.trim() || '?'
    const first = Array.from(src)[0] ?? '?'
    return first.toUpperCase()
}

function placeTabCapsule(animate: boolean): void {
    if (!tabsEl || !tabCapsuleEl || !tabAddBtnEl || !tabSavedBtnEl) {
        return
    }
    const target = activeTab === 'saved' ? tabSavedBtnEl : tabAddBtnEl
    const width = target.offsetWidth
    const height = target.offsetHeight
    if (!width || !height) {
        return
    }
    const apply = () => {
        if (!tabCapsuleEl) return
        tabCapsuleEl.style.width = `${width}px`
        tabCapsuleEl.style.height = `${height}px`
        tabCapsuleEl.style.transform = `translate3d(${target.offsetLeft}px, ${target.offsetTop}px, 0)`
    }
    if (!animate) {
        tabCapsuleEl.classList.remove('is-ready')
        apply()
        void tabCapsuleEl.offsetWidth
        tabCapsuleEl.classList.add('is-ready')
        return
    }
    apply()
    tabCapsuleEl.classList.add('is-ready')
}

function updateTabLabels(): void {
    if (tabAddBtnEl) {
        tabAddBtnEl.textContent = addonText('快速添加', 'Quick add')
        tabAddBtnEl.setAttribute('aria-selected', activeTab === 'add' ? 'true' : 'false')
        tabAddBtnEl.classList.toggle('is-active', activeTab === 'add')
    }
    if (tabSavedBtnEl) {
        tabSavedBtnEl.textContent = addonText(`已保存 (${savedLinks.length})`, `Saved (${savedLinks.length})`)
        tabSavedBtnEl.setAttribute('aria-selected', activeTab === 'saved' ? 'true' : 'false')
        tabSavedBtnEl.classList.toggle('is-active', activeTab === 'saved')
    }
    if (addPanelEl) {
        addPanelEl.hidden = activeTab !== 'add'
    }
    if (savedPanelEl) {
        savedPanelEl.hidden = activeTab !== 'saved'
    }
}

function setActiveTab(tab: QaTab, animate = true): void {
    activeTab = tab
    if (tab !== 'saved') {
        editingId = null
    }
    updateTabLabels()
    requestAnimationFrame(() => {
        placeTabCapsule(animate)
        if (!dialogOpen) return
        if (tab === 'add') {
            focusActiveComposer()
        } else if (filterInputEl && savedLinks.length >= 4) {
            filterInputEl.focus({ preventScroll: true })
        }
    })
}

function focusActiveComposer(): void {
    const target = bulkMode ? textareaEl : singleInputEl
    if (!target) return
    target.focus({ preventScroll: true })
    const len = target.value.length
    target.setSelectionRange(len, len)
}

function syncComposerMode(): void {
    if (singleWrapEl) singleWrapEl.hidden = bulkMode
    if (bulkWrapEl) bulkWrapEl.hidden = !bulkMode
    if (modeToggleBtnEl) {
        modeToggleBtnEl.textContent = bulkMode
            ? addonText('返回单行添加', 'Single URL mode')
            : addonText('批量粘贴多条 ▾', 'Bulk paste ▾')
    }
    updateSinglePreview()
    updateBulkPreview()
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

async function reloadSavedLinks(): Promise<void> {
    const sync = await storage.sync.get()
    savedLinks = Object.values(sync).filter((val): val is LinkElem => isLink(val) && isElem(val))
    updateTabLabels()
    updateStarterStates()
    renderSavedLinks()
    requestAnimationFrame(() => placeTabCapsule(false))
}

function renderSavedLinks(): void {
    if (!savedListEl) return
    if (filterWrapEl) {
        filterWrapEl.hidden = savedLinks.length < 4
    }
    savedListEl.innerHTML = ''

    if (savedLinks.length === 0) {
        const emptyWrap = document.createElement('div')
        emptyWrap.className = 'addon-qa-saved-empty-wrap'
        const empty = document.createElement('p')
        empty.className = 'addon-qa-saved-empty'
        empty.textContent = addonText(
            '还没有保存任何网站',
            'No saved sites yet',
        )
        const goBtn = document.createElement('button')
        goBtn.type = 'button'
        goBtn.className = 'addon-qa-go-add'
        goBtn.textContent = addonText('去添加常用网站', 'Add favorite sites')
        goBtn.addEventListener('click', () => {
            setActiveTab('add', true)
        })
        emptyWrap.append(empty, goBtn)
        savedListEl.appendChild(emptyWrap)
        return
    }

    const q = filterQuery.trim().toLowerCase()
    const visible = q
        ? savedLinks.filter((link) => {
            const title = (link.title || '').toLowerCase()
            const host = getHostnameLabel(link.url).toLowerCase()
            return title.includes(q) || host.includes(q) || link.url.toLowerCase().includes(q)
        })
        : savedLinks

    if (visible.length === 0) {
        const empty = document.createElement('p')
        empty.className = 'addon-qa-saved-empty'
        empty.textContent = addonText('没有匹配的链接', 'No matching links')
        savedListEl.appendChild(empty)
        return
    }

    for (const link of visible) {
        const row = document.createElement('div')
        row.className = 'addon-qa-saved-row'

        const displayName = link.title || inferTitleFromUrl(link.url)
        const hostLabel = getHostnameLabel(link.url)

        if (editingId === link._id) {
            row.classList.add('is-editing')
            const form = document.createElement('div')
            form.className = 'addon-qa-edit-form'

            const titleInput = document.createElement('input')
            titleInput.type = 'text'
            titleInput.className = 'addon-qa-edit-input'
            titleInput.value = displayName
            titleInput.placeholder = addonText('标题', 'Title')
            titleInput.setAttribute('aria-label', addonText('链接标题', 'Link title'))

            const urlInput = document.createElement('input')
            urlInput.type = 'text'
            urlInput.className = 'addon-qa-edit-input'
            urlInput.value = link.url
            urlInput.spellcheck = false
            urlInput.placeholder = 'https://example.com'
            urlInput.setAttribute('aria-label', addonText('链接网址', 'Link URL'))

            const btnRow = document.createElement('div')
            btnRow.className = 'addon-qa-edit-actions'

            const cancelBtn = document.createElement('button')
            cancelBtn.type = 'button'
            cancelBtn.className = 'addon-qa-edit-cancel'
            cancelBtn.textContent = addonText('取消', 'Cancel')
            cancelBtn.addEventListener('click', () => {
                editingId = null
                renderSavedLinks()
            })

            const saveBtn = document.createElement('button')
            saveBtn.type = 'button'
            saveBtn.className = 'addon-qa-primary addon-qa-edit-save'
            saveBtn.textContent = addonText('保存', 'Save')

            const commitEdit = () => {
                if (saveBtn.disabled) return
                const nextUrl = normalizeLinkUrl(urlInput.value)
                if (!nextUrl) {
                    showAddonToast(addonText('请输入有效的网址', 'Please enter a valid URL'))
                    urlInput.focus()
                    return
                }
                const nextTitle = titleInput.value.trim() || inferTitleFromUrl(nextUrl)
                saveBtn.disabled = true
                void quickLinks(undefined, {
                    updateLink: {
                        id: link._id,
                        title: nextTitle,
                        url: nextUrl,
                    },
                }).then(async () => {
                    editingId = null
                    await reloadSavedLinks()
                    showAddonToast(addonText(`已更新：${nextTitle}`, `Updated: ${nextTitle}`))
                }).finally(() => {
                    saveBtn.disabled = false
                })
            }

            saveBtn.addEventListener('click', commitEdit)
            const onEditKey = (event: KeyboardEvent) => {
                if (isImeEvent(event)) return
                if (event.key === 'Escape') {
                    event.preventDefault()
                    event.stopPropagation()
                    editingId = null
                    renderSavedLinks()
                    return
                }
                if (event.key === 'Enter') {
                    event.preventDefault()
                    commitEdit()
                }
            }
            titleInput.addEventListener('keydown', onEditKey)
            urlInput.addEventListener('keydown', onEditKey)

            btnRow.append(cancelBtn, saveBtn)
            form.append(titleInput, urlInput, btnRow)
            row.appendChild(form)
            savedListEl.appendChild(row)
            requestAnimationFrame(() => titleInput.focus({ preventScroll: true }))
            continue
        }

        const avatar = document.createElement('span')
        avatar.className = 'addon-qa-avatar'
        avatar.setAttribute('aria-hidden', 'true')
        avatar.style.setProperty('--qa-avatar-hue', String(hashHue(hostLabel)))
        avatar.textContent = avatarChar(displayName, hostLabel)

        const info = document.createElement('div')
        info.className = 'addon-qa-saved-info'
        const name = document.createElement('span')
        name.className = 'addon-qa-saved-title'
        name.textContent = displayName
        const host = document.createElement('span')
        host.className = 'addon-qa-saved-host'
        host.textContent = hostLabel
        info.append(name, host)

        const rowActions = document.createElement('div')
        rowActions.className = 'addon-qa-row-actions'

        const editBtn = document.createElement('button')
        editBtn.type = 'button'
        editBtn.className = 'addon-qa-row-btn addon-qa-edit'
        editBtn.textContent = '✎'
        editBtn.setAttribute('aria-label', addonText(`编辑 ${displayName}`, `Edit ${displayName}`))
        editBtn.title = addonText('编辑', 'Edit')
        editBtn.addEventListener('click', () => {
            editingId = link._id
            renderSavedLinks()
        })

        const delBtn = document.createElement('button')
        delBtn.type = 'button'
        delBtn.className = 'addon-qa-row-btn addon-qa-del'
        delBtn.textContent = '✕'
        delBtn.setAttribute('aria-label', addonText(`删除 ${displayName}`, `Delete ${displayName}`))
        delBtn.title = addonText('删除', 'Delete')
        delBtn.addEventListener('click', () => {
            if (delBtn.disabled) return
            delBtn.disabled = true
            void quickLinks(undefined, { deleteLinks: [link._id] }).then(() => {
                savedLinks = savedLinks.filter((item) => item._id !== link._id)
                updateTabLabels()
                renderSavedLinks()
                updateStarterStates()
                requestAnimationFrame(() => placeTabCapsule(false))
                showAddonToast(addonText(`已删除：${displayName}`, `Deleted: ${displayName}`))
            }).finally(() => {
                delBtn.disabled = false
            })
        })

        rowActions.append(editBtn, delBtn)
        row.append(avatar, info, rowActions)
        savedListEl.appendChild(row)
    }
}

function updateSinglePreview(): ParsedLinkInput | null {
    const parsed = parseSingleLinkLine(singleInputEl?.value ?? '')
    if (singleSubmitBtnEl) {
        singleSubmitBtnEl.disabled = !parsed
        singleSubmitBtnEl.textContent = addonText('添加', 'Add')
    }
    return parsed
}

function updateBulkPreview(): ParsedLinkInput[] {
    const parsed = parseBulkLinks(textareaEl?.value ?? '')
    if (countEl) {
        countEl.textContent = parsed.length > 0
            ? addonText(`已识别 ${parsed.length} 条链接`, `${parsed.length} link(s) detected`)
            : addonText('每行一条，支持网址或 Markdown', 'One per line, URLs or Markdown')
    }
    if (submitBtnEl) {
        submitBtnEl.disabled = parsed.length === 0
        submitBtnEl.textContent = parsed.length > 0
            ? addonText(`添加 ${parsed.length} 条`, `Add ${parsed.length}`)
            : addonText('添加', 'Add')
    }
    return parsed
}

function syncDialogLabels(): void {
    dialogEl?.setAttribute('aria-label', addonText('添加与管理链接', 'Add and manage links'))
    if (titleEl) titleEl.textContent = addonText('添加与管理链接', 'Add & manage links')
    if (closeBtnEl) closeBtnEl.setAttribute('aria-label', addonText('关闭', 'Close'))
    if (groupLabelEl) groupLabelEl.textContent = addonText('添加到分组', 'Add to group')
    if (singleInputEl) {
        singleInputEl.placeholder = addonText(
            '输入或粘贴网址，如 bilibili.com',
            'Enter or paste a URL, e.g. github.com',
        )
    }
    if (textareaEl) {
        textareaEl.placeholder = addonText(
            '每行一条，支持网址、标题+网址或 [标题](网址)',
            'One per line: URL, Title URL, or [Title](URL)',
        )
    }
    if (shortcutHintEl) shortcutHintEl.textContent = addonText('Ctrl+Enter 添加', 'Ctrl+Enter to add')
    if (startersLabelEl) startersLabelEl.textContent = addonText('常用推荐', 'Popular sites')
    if (importBtnEl) importBtnEl.textContent = addonText('从浏览器书签导入 →', 'Import browser bookmarks →')
    if (filterInputEl) {
        filterInputEl.placeholder = addonText('筛选已保存链接…', 'Filter saved links…')
        filterInputEl.setAttribute('aria-label', addonText('筛选已保存链接', 'Filter saved links'))
    }
    updateTabLabels()
    syncComposerMode()
    renderSavedLinks()
    updateStarterStates()
    requestAnimationFrame(() => placeTabCapsule(false))
}

async function addParsedItems(items: ParsedLinkInput[]): Promise<void> {
    if (items.length === 0) return
    const group = groupRowEl && !groupRowEl.hidden ? groupSelectEl?.value || undefined : undefined
    const payload = items.map((item) => group ? { ...item, group } : item)
    markSpotlightOnboarded()
    await quickLinks(undefined, { addLinks: payload })
    document.dispatchEvent(new CustomEvent('addon-group-command', { detail: { action: 'expand' } }))
    await reloadSavedLinks()
    const sync = await storage.sync.get('quicklinks')
    showAddonToast(
        sync.quicklinks
            ? addonText(
                items.length === 1 ? `已添加：${items[0].title}` : `已添加 ${items.length} 个链接`,
                items.length === 1 ? `Added: ${items[0].title}` : `Added ${items.length} link(s)`,
            )
            : addonText(
                `已添加 ${items.length} 个链接（可在 Spotlight 直接首拼搜索）`,
                `Added ${items.length} link(s) — searchable in Spotlight`,
            ),
    )
}

async function submitSingleAdd(): Promise<void> {
    const item = updateSinglePreview()
    if (!item) {
        if (singleInputEl?.value.trim()) {
            showAddonToast(addonText('请输入有效的网址', 'Please enter a valid URL'))
        }
        return
    }
    if (singleSubmitBtnEl) singleSubmitBtnEl.disabled = true
    try {
        await addParsedItems([item])
        if (singleInputEl) singleInputEl.value = ''
        updateSinglePreview()
        singleInputEl?.focus({ preventScroll: true })
    } finally {
        updateSinglePreview()
    }
}

async function submitBulkAdd(): Promise<void> {
    const items = updateBulkPreview()
    if (items.length === 0) {
        return
    }
    if (submitBtnEl) submitBtnEl.disabled = true
    try {
        await addParsedItems(items)
        if (textareaEl) textareaEl.value = ''
        updateBulkPreview()
        closeQuickAddDialog()
    } finally {
        updateBulkPreview()
    }
}

export function resolveQuickAddEscapeAction(state: {
    dialogOpen: boolean
    isComposing: boolean
    keyCode: number
    key: string
    code: string
    repeat: boolean
    editing: boolean
    filterActiveWithQuery: boolean
}): 'ignore' | 'swallow' | 'cancel-edit' | 'clear-filter' | 'close' {
    if (!state.dialogOpen) {
        return 'ignore'
    }
    if (state.key !== 'Escape' && state.code !== 'Escape') {
        return 'ignore'
    }
    if (state.isComposing || state.keyCode === 229) {
        return 'ignore'
    }
    if (state.repeat) {
        return 'swallow'
    }
    if (state.editing) {
        return 'cancel-edit'
    }
    if (state.filterActiveWithQuery) {
        return 'clear-filter'
    }
    return 'close'
}

export function hitTestElementRect(
    rect:
        | { left: number; right: number; top: number; bottom: number; width: number; height: number }
        | null
        | undefined,
    x: number,
    y: number,
): boolean {
    return Boolean(
        rect &&
            rect.width > 0 &&
            rect.height > 0 &&
            x >= rect.left &&
            x <= rect.right &&
            y >= rect.top &&
            y <= rect.bottom,
    )
}

function ensureDom(): void {
    if (dialogEl) {
        return
    }

    backdropEl = document.createElement('div')
    backdropEl.id = 'addon-quick-add-backdrop'
    let pointerDownOnBackdrop = false
    backdropEl.addEventListener('pointerdown', (event) => {
        pointerDownOnBackdrop = event.target === backdropEl && event.button === 0
    })
    backdropEl.addEventListener('pointercancel', () => {
        pointerDownOnBackdrop = false
    })
    backdropEl.addEventListener('click', (event) => {
        const wasDown = pointerDownOnBackdrop
        pointerDownOnBackdrop = false
        if ((!wasDown && event.detail > 0) || event.target !== backdropEl) {
            return
        }
        event.preventDefault()
        event.stopPropagation()
        const gear = document.getElementById('show-settings')
        const hitGear = hitTestElementRect(gear?.getBoundingClientRect(), event.clientX, event.clientY)
        closeQuickAddDialog()
        if (hitGear && !document.getElementById('settings')?.classList.contains('shown')) {
            document.dispatchEvent(new CustomEvent('toggle-settings'))
        }
    })

    dialogEl = document.createElement('div')
    dialogEl.id = 'addon-quick-add'
    dialogEl.setAttribute('role', 'dialog')
    dialogEl.setAttribute('aria-modal', 'true')
    dialogEl.setAttribute('aria-label', '添加与管理链接')

    const header = document.createElement('div')
    header.className = 'addon-qa-head'
    const title = document.createElement('strong')
    titleEl = title
    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.className = 'addon-qa-close'
    closeBtn.textContent = 'ESC'
    closeBtnEl = closeBtn
    closeBtn.addEventListener('click', () => {
        closeQuickAddDialog()
    })
    header.append(title, closeBtn)

    tabsEl = document.createElement('div')
    tabsEl.className = 'addon-qa-tabs'
    tabsEl.setAttribute('role', 'tablist')
    tabCapsuleEl = document.createElement('span')
    tabCapsuleEl.className = 'addon-qa-tab-capsule'
    tabCapsuleEl.setAttribute('aria-hidden', 'true')

    tabAddBtnEl = document.createElement('button')
    tabAddBtnEl.type = 'button'
    tabAddBtnEl.className = 'addon-qa-tab'
    tabAddBtnEl.setAttribute('role', 'tab')
    tabAddBtnEl.dataset.tab = 'add'
    tabAddBtnEl.addEventListener('click', () => setActiveTab('add', true))

    tabSavedBtnEl = document.createElement('button')
    tabSavedBtnEl.type = 'button'
    tabSavedBtnEl.className = 'addon-qa-tab'
    tabSavedBtnEl.setAttribute('role', 'tab')
    tabSavedBtnEl.dataset.tab = 'saved'
    tabSavedBtnEl.addEventListener('click', () => setActiveTab('saved', true))

    tabsEl.append(tabCapsuleEl, tabAddBtnEl, tabSavedBtnEl)

    // ─── Tab 1: Quick Add ───
    addPanelEl = document.createElement('div')
    addPanelEl.className = 'addon-qa-panel'
    addPanelEl.dataset.panel = 'add'
    addPanelEl.setAttribute('role', 'tabpanel')

    groupRowEl = document.createElement('label')
    groupRowEl.className = 'addon-qa-group'
    groupLabelEl = document.createElement('span')
    groupSelectEl = document.createElement('select')
    groupSelectEl.id = 'addon-qa-group'
    groupRowEl.append(groupLabelEl, groupSelectEl)

    const composer = document.createElement('div')
    composer.className = 'addon-qa-composer'

    singleWrapEl = document.createElement('div')
    singleWrapEl.className = 'addon-qa-single-row'
    singleInputEl = document.createElement('input')
    singleInputEl.id = 'addon-qa-single-input'
    singleInputEl.type = 'text'
    singleInputEl.autocomplete = 'off'
    singleInputEl.spellcheck = false
    singleInputEl.addEventListener('input', () => {
        updateSinglePreview()
    })
    singleInputEl.addEventListener('paste', (event: ClipboardEvent) => {
        const pasted = event.clipboardData?.getData('text/plain') ?? ''
        if (pasted.includes('\n')) {
            event.preventDefault()
            bulkMode = true
            if (textareaEl) {
                textareaEl.value = pasted.trim()
            }
            syncComposerMode()
            requestAnimationFrame(() => focusActiveComposer())
        }
    })
    singleInputEl.addEventListener('keydown', (event: KeyboardEvent) => {
        if (isImeEvent(event)) return
        if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            closeQuickAddDialog()
            return
        }
        if (event.key === 'Enter') {
            event.preventDefault()
            void submitSingleAdd()
        }
    })
    singleSubmitBtnEl = document.createElement('button')
    singleSubmitBtnEl.type = 'button'
    singleSubmitBtnEl.className = 'addon-qa-primary addon-qa-single-submit'
    singleSubmitBtnEl.addEventListener('click', () => {
        void submitSingleAdd()
    })
    singleWrapEl.append(singleInputEl, singleSubmitBtnEl)

    bulkWrapEl = document.createElement('div')
    bulkWrapEl.className = 'addon-qa-bulk-wrap'
    bulkWrapEl.hidden = true
    textareaEl = document.createElement('textarea')
    textareaEl.id = 'addon-qa-input'
    textareaEl.rows = 4
    textareaEl.spellcheck = false
    textareaEl.addEventListener('input', () => {
        updateBulkPreview()
    })
    textareaEl.addEventListener('keydown', (event: KeyboardEvent) => {
        if (isImeEvent(event)) return
        if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            closeQuickAddDialog()
            return
        }
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
            event.preventDefault()
            void submitBulkAdd()
        }
    })
    const meta = document.createElement('div')
    meta.className = 'addon-qa-meta'
    countEl = document.createElement('span')
    countEl.className = 'addon-qa-count'
    const metaRight = document.createElement('div')
    metaRight.className = 'addon-qa-meta-right'
    shortcutHintEl = document.createElement('span')
    shortcutHintEl.className = 'addon-qa-kbd'
    submitBtnEl = document.createElement('button')
    submitBtnEl.type = 'button'
    submitBtnEl.className = 'addon-qa-primary addon-qa-bulk-submit'
    submitBtnEl.addEventListener('click', () => {
        void submitBulkAdd()
    })
    metaRight.append(shortcutHintEl, submitBtnEl)
    meta.append(countEl, metaRight)
    bulkWrapEl.append(textareaEl, meta)

    const modeBar = document.createElement('div')
    modeBar.className = 'addon-qa-mode-bar'
    modeToggleBtnEl = document.createElement('button')
    modeToggleBtnEl.type = 'button'
    modeToggleBtnEl.className = 'addon-qa-mode-toggle'
    modeToggleBtnEl.addEventListener('click', () => {
        if (!bulkMode) {
            const current = singleInputEl?.value.trim() ?? ''
            if (textareaEl && current && !textareaEl.value.trim()) {
                textareaEl.value = current
            }
            bulkMode = true
        } else {
            bulkMode = false
        }
        syncComposerMode()
        requestAnimationFrame(() => focusActiveComposer())
    })
    modeBar.appendChild(modeToggleBtnEl)

    composer.append(singleWrapEl, bulkWrapEl, modeBar)

    const startersSection = document.createElement('div')
    startersSection.className = 'addon-qa-starters-section'
    startersLabelEl = document.createElement('span')
    startersLabelEl.className = 'addon-qa-section-label'
    startersEl = document.createElement('div')
    startersEl.className = 'addon-qa-starters'
    startersEl.setAttribute('role', 'group')
    for (const starter of QUICK_STARTERS) {
        const pill = document.createElement('button')
        pill.type = 'button'
        pill.className = 'addon-qa-starter-pill'
        pill.dataset.url = starter.url
        pill.addEventListener('click', () => {
            if (pill.disabled) return
            const key = normalizeUrlKey(starter.url)
            const displayTitle = addonText(starter.title, starter.titleEn)
            const existing = savedLinks.find((item) => normalizeUrlKey(item.url) === key)
            pill.disabled = true
            if (existing) {
                void quickLinks(undefined, { deleteLinks: [existing._id] }).then(async () => {
                    await reloadSavedLinks()
                    showAddonToast(addonText(`已移除：${displayTitle}`, `Removed: ${displayTitle}`))
                }).finally(() => {
                    pill.disabled = false
                })
                return
            }
            const group = groupRowEl && !groupRowEl.hidden ? groupSelectEl?.value || undefined : undefined
            const item = group
                ? { title: displayTitle, url: starter.url, group }
                : { title: displayTitle, url: starter.url }
            markSpotlightOnboarded()
            void quickLinks(undefined, { addLinks: [item] }).then(async () => {
                document.dispatchEvent(new CustomEvent('addon-group-command', { detail: { action: 'expand' } }))
                await reloadSavedLinks()
                showAddonToast(addonText(`已添加：${displayTitle}`, `Added: ${displayTitle}`))
            }).finally(() => {
                pill.disabled = false
            })
        })
        startersEl.appendChild(pill)
    }
    startersSection.append(startersLabelEl, startersEl)

    const footer = document.createElement('div')
    footer.className = 'addon-qa-footer'
    const importBtn = document.createElement('button')
    importBtn.type = 'button'
    importBtn.className = 'addon-qa-import-link'
    importBtnEl = importBtn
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
    footer.appendChild(importBtn)

    addPanelEl.append(groupRowEl, composer, startersSection, footer)

    // ─── Tab 2: Saved Links ───
    savedPanelEl = document.createElement('div')
    savedPanelEl.className = 'addon-qa-panel'
    savedPanelEl.dataset.panel = 'saved'
    savedPanelEl.setAttribute('role', 'tabpanel')
    savedPanelEl.hidden = true

    filterWrapEl = document.createElement('div')
    filterWrapEl.className = 'addon-qa-filter-wrap'
    filterWrapEl.hidden = true
    filterInputEl = document.createElement('input')
    filterInputEl.id = 'addon-qa-filter'
    filterInputEl.type = 'search'
    filterInputEl.autocomplete = 'off'
    filterInputEl.spellcheck = false
    filterInputEl.addEventListener('input', () => {
        filterQuery = filterInputEl?.value ?? ''
        renderSavedLinks()
    })
    filterInputEl.addEventListener('keydown', (event: KeyboardEvent) => {
        if (isImeEvent(event)) return
        if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            if (filterQuery) {
                filterQuery = ''
                if (filterInputEl) filterInputEl.value = ''
                renderSavedLinks()
            } else {
                closeQuickAddDialog()
            }
        }
    })
    filterWrapEl.appendChild(filterInputEl)

    savedListEl = document.createElement('div')
    savedListEl.className = 'addon-qa-saved-list'
    savedPanelEl.append(filterWrapEl, savedListEl)

    dialogEl.append(header, tabsEl, addPanelEl, savedPanelEl)
    document.body.append(backdropEl, dialogEl)

    document.addEventListener('addon-lang-changed', () => {
        syncDialogLabels()
    })
    document.addEventListener('addon-overlay-open', (event: Event) => {
        const source = (event as CustomEvent<{ source?: string }>).detail?.source
        if (source !== 'quick-add') {
            closeQuickAddDialog()
        }
    })
    document.addEventListener('addon-soundscape-open', () => {
        closeQuickAddDialog()
    })
    document.addEventListener('addon-settings-open', () => {
        closeQuickAddDialog()
    })
    globalThis.addEventListener('keydown', (event: KeyboardEvent) => {
        const action = resolveQuickAddEscapeAction({
            dialogOpen,
            isComposing: event.isComposing,
            keyCode: event.keyCode,
            key: event.key,
            code: event.code,
            repeat: event.repeat,
            editing: editingId !== null,
            filterActiveWithQuery: event.target === filterInputEl && Boolean(filterQuery),
        })
        if (action === 'ignore') {
            return
        }
        event.preventDefault()
        event.stopImmediatePropagation()
        if (action === 'cancel-edit') {
            editingId = null
            renderSavedLinks()
            return
        }
        if (action === 'clear-filter') {
            filterQuery = ''
            if (filterInputEl) filterInputEl.value = ''
            renderSavedLinks()
            return
        }
        if (action === 'close') {
            closeQuickAddDialog()
        }
    }, true)
    globalThis.addEventListener('resize', () => {
        if (dialogOpen) placeTabCapsule(false)
    })
}

export function openQuickAddDialog(initialText = ''): void {
    ensureDom()
    if (!backdropEl || !dialogEl || !textareaEl || !singleInputEl || !groupRowEl || !groupSelectEl) {
        return
    }

    dialogOpen = true
    editingId = null
    filterQuery = ''
    if (filterInputEl) filterInputEl.value = ''
    activeTab = 'add'
    bulkMode = initialText.includes('\n')
    if (bulkMode) {
        textareaEl.value = initialText
        singleInputEl.value = ''
    } else {
        singleInputEl.value = initialText
        textareaEl.value = ''
    }

    document.dispatchEvent(new CustomEvent('addon-overlay-open', { detail: { source: 'quick-add' } }))
    document.body.classList.add('addon-quick-add-open')
    backdropEl.classList.add('is-open')
    dialogEl.classList.add('is-open')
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
        } else {
            groupRowEl.hidden = false
            for (const name of editable) {
                const option = document.createElement('option')
                option.value = name
                option.textContent = name === 'default' ? addonText('默认分组', 'Default') : name
                groupSelectEl.appendChild(option)
            }
            const preferred = editable.includes(sync.linkgroups.selected) ? sync.linkgroups.selected : editable[0]
            groupSelectEl.value = preferred
        }

        savedLinks = Object.values(sync).filter((val): val is LinkElem => isLink(val) && isElem(val))
        updateTabLabels()
        renderSavedLinks()
        updateStarterStates()
        requestAnimationFrame(() => placeTabCapsule(false))
    })

    requestAnimationFrame(() => {
        placeTabCapsule(false)
        focusActiveComposer()
    })
}

export function closeQuickAddDialog(): void {
    if (!dialogOpen) {
        return
    }
    dialogOpen = false
    editingId = null
    document.body.classList.remove('addon-quick-add-open')
    backdropEl?.classList.remove('is-open')
    dialogEl?.classList.remove('is-open')
    singleInputEl?.blur()
    textareaEl?.blur()
    filterInputEl?.blur()
}
