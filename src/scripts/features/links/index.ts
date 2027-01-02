import { addGroup, changeGroupTitle, deleteGroup, initGroups, moveGroups, toggleGroups } from './groups.ts'
import { initBookmarkSync, syncBookmarks } from './bookmarks.ts'
import { openContextMenu } from '../contextmenu.ts'
import { clearDdgHostFailure, createMonogramSvgDataUri, loadFaviconWithFallback } from './favicon.ts'
import { storeIconFile } from './fileicons.ts'
import { folderClick } from './folders.ts'
import { startDrag } from './drag.ts'
import {
    createTitle,
    getDefaultIcon,
    getLiFromEvent,
    getLinksInFolder,
    getLinksInGroup,
    isElem,
    isLink,
    isTypingTarget,
} from './helpers.ts'

import { isSafeHttpUrl, randomString, sanitizeHttpUrl, stringMaxSize } from '../../shared/generic.ts'
import { displayInterface } from '../../shared/display.ts'
import { getHTMLTemplate } from '../../shared/dom.ts'
import { eventDebounce } from '../../utils/debounce.ts'
import { tradThis } from '../../utils/translations.ts'
import { storage } from '../../storage.ts'
import { showAddonToast } from '../../addons/addon-toast.ts'
import { addonText } from '../../addons/addon-i18n.ts'
import { isOnlineEnhanceEnabled } from '../../addons/addon-store.ts'

import type { Link, LinkElem, LinkFolder, LinkIcon } from '../../../types/shared.ts'
import type { Local } from '../../../types/local.ts'
import type { Advanced, Sync } from '../../../types/sync.ts'

type AddLinks = {
    title: string
    url: string
    group?: string
}[]

type UpdateLink = {
    id: string
    url?: string
    title: string
    icon?: LinkIcon
    file?: File
}

type AddGroups = {
    title: string
    sync?: boolean
}[]

type MoveToFolder = {
    source: string
    target: string
}

type MoveToGroup = {
    source?: string
    target: string
    ids: string[]
}

type SubmitLink = {
    type: 'link'
    links: AddLinks
}

type SubmitFolder = {
    type: 'folder'
    ids: string[]
    title?: string
    group?: string
}

type LinksUpdate = {
    iconradius?: string
    row?: string
    newtab?: boolean
    groups?: boolean
    addLinks?: AddLinks
    addGroups?: AddGroups
    addFolder?: { ids: string[]; group?: string }
    updateLink?: UpdateLink
    moveLinks?: string[]
    moveGroups?: string[]
    concatFolders?: MoveToFolder
    moveToFolder?: MoveToFolder
    moveToGroup?: MoveToGroup
    moveOutFolder?: { ids: string[]; group: string }
    deleteGroup?: string
    deleteLinks?: string[]
    refreshIcons?: string[]
    groupTitle?: { old: string; new: string }
    styles?: { style?: string; titles?: boolean; backgrounds?: boolean }
}

type LinkGroups = {
    links: Link[]
    title: string
    pinned: boolean
    synced: boolean
    lis: HTMLLIElement[]
    div: HTMLDivElement | null
}[]

type LinksInit = {
    sync: Sync
    local: Local
}

const domlinkblocks = document.getElementById('linkblocks') as HTMLDivElement
let initIconList: [HTMLImageElement, string, string][] = []
let selectallTimer: ReturnType<typeof setTimeout>

export async function quickLinks(init?: LinksInit, event?: LinksUpdate): Promise<void> {
    if (event) {
        await linksUpdate(event)
        return
    }

    if (!init) {
        return
    }

    const { sync, local } = init

    // set class before appendBlock, cannot be moved
    domlinkblocks.classList.add(sync.linkstyle ?? 'large')
    domlinkblocks.classList.toggle('titles', sync.linktitles)
    domlinkblocks.classList.toggle('backgrounds', sync.linkbackgrounds)
    domlinkblocks.classList.toggle('hidden', !sync.quicklinks)

    document.addEventListener('keydown', (event) => {
        openLinksWithKeyboard(init.sync.advanced, event)
    })
    document.addEventListener('keyup', removeLinkClicking)

    if (sync.linkgroups.synced.length > 0) {
        await initBookmarkSync(sync)
    }

    if (repairLinkGroupParents(sync)) {
        void storage.sync.set(sync)
    }

    initGroups(sync, !!init)
    initRows(sync.linksrow, sync.linkstyle)
    initblocks(sync, local)
}

export function repairLinkGroupParents(data: Sync): boolean {
    let changed = false
    const rawGroups = Array.isArray(data.linkgroups?.groups) ? data.linkgroups.groups : []
    const groups = rawGroups.filter((group) => typeof group === 'string' && group.length > 0)
    if (groups.length === 0) {
        groups.push('default')
        changed = true
    } else if (groups.length !== rawGroups.length) {
        changed = true
    }
    data.linkgroups.groups = groups

    const synced = Array.isArray(data.linkgroups?.synced) ? data.linkgroups.synced : []
    const editableGroups = groups.filter((group) => !synced.includes(group))
    if (!data.linkgroups.selected || !groups.includes(data.linkgroups.selected)) {
        data.linkgroups.selected = editableGroups[0] ?? groups[0]
        changed = true
    }

    const folderIds = new Set<string>()
    for (const value of Object.values(data)) {
        if (isLink(value) && value.folder === true) {
            folderIds.add(value._id)
        }
    }

    const fallbackParent = editableGroups.includes('default') ? 'default' : (editableGroups[0] ?? 'default')

    for (const value of Object.values(data)) {
        if (!isLink(value)) {
            continue
        }
        const parent = value.parent
        const isValidGroup = typeof parent === 'string' && parent.length > 0 && groups.includes(parent)
        const isValidFolder = typeof parent === 'string' && folderIds.has(parent)
        if (!isValidGroup && !isValidFolder) {
            if (!groups.includes(fallbackParent)) {
                groups.push(fallbackParent)
            }
            value.parent = fallbackParent
            changed = true
        }
    }

    return changed
}

// Initialisation

function escapeAttrValue(value: string): string {
    return typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(value)
        : value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')
}

export function initblocks(sync: Sync, local?: Local): true {
    const allLinks = Object.values(sync).filter((val) => isLink(val)) as Link[]
    const { pinned, synced, selected } = sync.linkgroups
    const activeGroups: LinkGroups = []

    for (const group of [...pinned, selected]) {
        const div = document.querySelector<HTMLDivElement>(`.link-group[data-group="${escapeAttrValue(group)}"]`)
        const folder = div?.dataset.folder
        const lis: HTMLLIElement[] = []
        const links = folder ? getLinksInFolder(sync, folder) : getLinksInGroup(sync, group)

        activeGroups.push({
            lis,
            div,
            links,
            title: group,
            pinned: group !== selected,
            synced: synced?.includes(group),
        })
    }

    activeGroups.reverse()

    // Remove links that didn't make the cut
    const divs = activeGroups.map((g) => g.div)
    const usedLis = activeGroups.flatMap((group) => group.lis)

    for (const div of document.querySelectorAll<HTMLDivElement>('#linkblocks .link-group')) {
        for (const li of div.querySelectorAll<HTMLLIElement>('li')) {
            if (usedLis.includes(li) === false) {
                li.remove()
            }
        }

        if (divs.includes(div) === false) {
            div.remove()
        }
    }

    for (const group of activeGroups) {
        const linkgroup = group.div ?? getHTMLTemplate<HTMLDivElement>('link-group-template', '.link-group')
        const linksInFolders = allLinks.filter((link) => !link.folder && typeof link.parent === 'string')
        const linklist = linkgroup.querySelector<HTMLUListElement>('ul')
        const linktitle = linkgroup.querySelector<HTMLButtonElement>('button')
        const fragment = document.createDocumentFragment()
        const folderid = linkgroup.dataset.folder

        if (!(linklist && linktitle)) {
            throw new Error('Template not found')
        }

        if (group.synced) {
            group.links = syncBookmarks(group.title)
        }

        for (const link of group.links) {
            let li = group.lis.find((li) => li.id === link._id)

            if (li) {
                li.removeAttribute('style')
                linklist?.appendChild(li)
                continue
            }

            li = isElem(link)
                ? createElem(link, sync.linknewtab, sync.linkstyle)
                : createFolder(link, linksInFolders, sync.linkstyle)

            fragment.appendChild(li)

            li.addEventListener('keyup', openContextMenu)

            if (!group.synced) {
                li.addEventListener('click', selectAll)
                li.addEventListener('pointerdown', selectAll)
                li.addEventListener('pointerdown', startDrag)
            }
        }

        if (folderid) {
            linktitle.textContent = (sync[folderid] as LinkFolder).title
        } else {
            linktitle.textContent = group.title
        }

        linkgroup.dataset.group = group.title
        linkgroup.classList.toggle('pinned', group.pinned)
        linkgroup.classList.toggle('synced', group.synced)
        linklist.appendChild(fragment)
        domlinkblocks.prepend(linkgroup)

        if (group.title === 'topsites') {
            linktitle.textContent = tradThis('Most visited')
            linktitle.classList.add('topsites-title')
            linkgroup.classList.add('topsites-group')
        }

        if (group.title === 'default') {
            linktitle.textContent = tradThis('Default group')
        }
    }

    if (local) {
        createIcons(local)
    } else {
        storage.local.get().then((local) => {
            createIcons(local)
        })
    }

    setRadius(sync.linkiconradius)
    displayInterface('links')
    limitAltableLinks()

    return true
}

function createFolder(link: LinkFolder, folderChildren: Link[], style: Sync['linkstyle']): HTMLLIElement {
    const li = getHTMLTemplate<HTMLLIElement>('link-folder-template', 'li')
    const imgs = li.querySelectorAll('img')
    const span = li.querySelector('span')

    if (!(li && imgs && span)) {
        throw new Error('Template not found')
    }

    const linksInThisFolder = folderChildren
        .filter((l) => !l.folder && l.parent === link._id)
        .toSorted((a, b) => a.order - b.order)

    li.id = link._id
    span.textContent = createTitle(link)
    li.addEventListener('mouseup', folderClick)
    li.addEventListener('keydown', folderClick)

    for (let i = 0; i < linksInThisFolder.length; i++) {
        const img = imgs[i]
        const elem = linksInThisFolder[i]
        const isIconShown = img && isElem(elem) && style !== 'text'

        if (isIconShown) {
            const iconVal = getIconFromLinkElem(elem)
            if (!elem.icon?.value || elem.icon.type === 'auto') {
                img.dataset.autoUrl = elem.url
                img.dataset.autoTitle = elem.title
            }
            initIconList.push([img, iconVal, createMonogramSvgDataUri(elem.title, elem.url)])
        }
    }

    return li
}

function createElem(link: LinkElem, openInNewtab: boolean, style: Sync['linkstyle']): HTMLLIElement {
    const li = getHTMLTemplate<HTMLLIElement>('link-elem-template', 'li')
    const span = li.querySelector('span.link-elem-title')
    const anchor = li.querySelector('a')
    const img = li.querySelector('img')

    if (!(li && span && anchor && img)) {
        throw new Error('Template not found')
    }

    li.id = link._id
    anchor.href = sanitizeHttpUrl(link.url, '#')
    span.textContent = createTitle(link)

    if (style !== 'text') {
        const iconVal = getIconFromLinkElem(link)
        if (!link.icon?.value || link.icon.type === 'auto') {
            img.dataset.autoUrl = link.url
            img.dataset.autoTitle = link.title
        }
        initIconList.push([img, iconVal, createMonogramSvgDataUri(link.title, link.url)])
    }

    if (openInNewtab) {
        anchor.target = '_blank'
        anchor.rel = 'noopener noreferrer'
    }

    return li
}

function createIcons(local: Local): void {
    const onlineEnhance = isOnlineEnhanceEnabled()
    for (const [img, url, fallbackSvg] of initIconList) {
        if (url.startsWith('link')) {
            img.src = local[`x-icon-${url}`] ?? fallbackSvg
        } else if (img.dataset.autoUrl) {
            loadFaviconWithFallback(img, img.dataset.autoUrl, img.dataset.autoTitle ?? '', {
                onlineEnhance,
            })
        } else if (!navigator.onLine && /^https?:\/\//i.test(url)) {
            img.src = fallbackSvg
        } else if (/^https?:\/\//i.test(url)) {
            const probe = new Image()
            img.classList.add('is-icon-loading')
            img.closest('.link-icon')?.classList.add('is-icon-loading')
            const finish = (src: string): void => {
                img.src = src
                img.classList.remove('is-icon-loading')
                img.closest('.link-icon')?.classList.remove('is-icon-loading')
            }
            const timer = globalThis.setTimeout(() => {
                probe.onload = null
                probe.onerror = null
                finish(fallbackSvg)
            }, 2500)
            probe.onload = () => {
                globalThis.clearTimeout(timer)
                finish(probe.naturalWidth > 0 ? url : fallbackSvg)
            }
            probe.onerror = () => {
                globalThis.clearTimeout(timer)
                finish(fallbackSvg)
            }
            probe.src = url
        } else {
            img.onerror = () => {
                img.onerror = null
                img.src = fallbackSvg
            }
            img.src = url
        }
    }

    initIconList = []
}

export function refreshAutoLinkIcons(): void {
    const onlineEnhance = isOnlineEnhanceEnabled()
    const imgs = document.querySelectorAll<HTMLImageElement>('#linkblocks img[data-auto-url]')
    for (const img of imgs) {
        const url = img.dataset.autoUrl
        if (!url) continue
        loadFaviconWithFallback(img, url, img.dataset.autoTitle ?? '', {
            onlineEnhance,
        })
    }
}

export function computeLinksWidthEm(row: number, style: string, titles = false): number {
    const safeRow = Math.max(1, Math.round(Number.isFinite(row) ? row : 6))
    switch (style) {
        case 'large': {
            const gap = titles ? 0.72 : 0.3
            return Math.ceil((safeRow * 6.8 + (safeRow - 1) * gap) * 100) / 100 + 0.15
        }
        case 'medium': {
            const gap = titles ? 0.72 : 0.2
            return Math.ceil((safeRow * 5.1 + (safeRow - 1) * gap) * 100) / 100 + 0.15
        }
        case 'small': {
            return Math.ceil((safeRow * 2.5 + (safeRow - 1) * 1.5) * 100) / 100 + 0.15
        }
        case 'inline':
            return Math.ceil((11 + 2) * safeRow)
        case 'text':
            return Math.ceil((5 + 2) * safeRow)
        default:
            return Math.ceil(6.8 * safeRow)
    }
}

function initRows(row: number, style: string): void {
    const safeRow = Math.max(1, Math.round(Number.isFinite(row) ? row : 6))
    const titles = domlinkblocks?.classList.contains('titles') ?? false
    document.documentElement.style.setProperty('--links-row', `${safeRow}`)
    document.documentElement.style.setProperty('--links-width', `${computeLinksWidthEm(safeRow, style, titles)}em`)
    document.dispatchEvent(new CustomEvent('addon-links-layout-changed'))
}

//	Select All

queueMicrotask(() => {
    document.addEventListener('stop-select-all', () => clearTimeout(selectallTimer))
    document.addEventListener('remove-select-all', removeSelectAll)
})

function selectAll(event: MouseEvent): void {
    clearTimeout(selectallTimer)

    const selectAllActive = domlinkblocks.className.includes('select-all')
    const primaryButton = !event.button || event.button === 0
    const pointerUpOrClick = event.type.includes('pointerup') || event.type.includes('click')
    const li = getLiFromEvent(event)

    // toggle selection
    if (selectAllActive && pointerUpOrClick) {
        if (primaryButton) {
            li?.classList.toggle('selected')
        }

        event.preventDefault()
        return
    }

    // start select all debounce
    if (!selectAllActive && primaryButton && event.type === 'pointerdown') {
        if ((event as PointerEvent)?.pointerType === 'touch') {
            return
        }

        selectallTimer = setTimeout(() => {
            domlinkblocks.classList.add('select-all')
        }, 600)
    }
}

function removeSelectAll(): void {
    clearTimeout(selectallTimer)
    domlinkblocks.classList.remove('select-all')
    for (const li of domlinkblocks.querySelectorAll('.link')) {
        li.classList.remove('selected')
    }
}

// Updates

export async function linksUpdate(update: LinksUpdate): Promise<void> {
    const keys = Object.keys(update)
    if (update.row && keys.length === 1) {
        setRows(update.row)
        return
    }
    if (update.iconradius !== undefined && keys.length === 1) {
        eventDebounce({ linkiconradius: update.iconradius }) // saving
        setRadius(update.iconradius)
        return
    }
    if (update.styles && keys.length === 1) {
        await setLinkStyle(update.styles)
        return
    }

    let data = await storage.sync.get()

    if (update.addLinks) {
        data = linkSubmission({ type: 'link', links: update.addLinks }, data)
    }
    if (update.addFolder) {
        data = linkSubmission({ type: 'folder', ...update.addFolder }, data)
    }
    if (update.addGroups) {
        data = addGroup(update.addGroups, data)
    }
    if (update.moveLinks) {
        data = moveLinks(update.moveLinks, data)
    }
    if (update.moveGroups) {
        data = moveGroups(update.moveGroups, data)
    }
    if (update.moveToGroup) {
        data = await moveToGroup(update.moveToGroup, data)
    }
    if (update.moveToFolder) {
        data = await moveToFolder(update.moveToFolder, data)
    }
    if (update.concatFolders) {
        data = concatFolders(update.concatFolders, data)
    }
    if (update.moveOutFolder) {
        data = await moveOutFolder(update.moveOutFolder, data)
    }
    if (update.updateLink) {
        data = updateLink(update.updateLink, data)
    }
    if (update.deleteLinks) {
        data = await deleteLinks(update.deleteLinks, data)
    }
    if (update.groupTitle) {
        data = changeGroupTitle(update.groupTitle, data)
    }
    if (update.deleteGroup !== undefined) {
        data = await deleteGroup(update.deleteGroup, data)
    }
    if (update.groups !== undefined) {
        data = toggleGroups(update.groups, data)
    }
    if (update.newtab !== undefined) {
        data = setOpenInNewTab(update.newtab, data)
    }
    if (update.refreshIcons) {
        data = refreshIcons(update.refreshIcons, data)
    }
    if (update.styles) {
        setLinkStyle(update.styles)
    }
    if (update.row) {
        setRows(update.row)
    }
    if (update.iconradius) {
        eventDebounce({ linkiconradius: update.iconradius }) // saving
        setRadius(update.iconradius)
    }

    if (update.styles || update.row) {
        return
    }

    await storage.sync.set(data)
}

function linkSubmission(args: SubmitLink | SubmitFolder, data: Sync): Sync {
    const type = args.type
    let newlinks: Link[] = []

    const groups = data.linkgroups.groups.filter((g) => typeof g === 'string' && g.length > 0)
    if (groups.length === 0) {
        groups.push('default')
    }
    const synced = data.linkgroups.synced ?? []
    const editableGroups = groups.filter((g) => !synced.includes(g))

    const resolveTargetGroup = (requested?: string): string => {
        if (requested && groups.includes(requested) && !synced.includes(requested)) {
            return requested
        }
        if (editableGroups.length > 0) {
            return editableGroups[0]
        }
        if (!groups.includes('default')) {
            groups.push('default')
        }
        return 'default'
    }

    if (type === 'link') {
        for (const link of args.links) {
            newlinks.push(validateLink(
                link.title,
                link.url,
                resolveTargetGroup(link.group || data.linkgroups.selected),
            ))
        }
    }

    if (type === 'folder') {
        const { ids, title, group } = args
        newlinks = addLinkFolder(ids, title, group)

        for (const id of ids) {
            const elem = data[id] as Link

            if (elem && !elem.folder) {
                elem.parent = newlinks[0]._id
            }
        }
    }

    data.linkgroups.groups = groups
    let selectedChanged = false
    if (
        !data.linkgroups.selected || !groups.includes(data.linkgroups.selected) ||
        synced.includes(data.linkgroups.selected)
    ) {
        data.linkgroups.selected = resolveTargetGroup(data.linkgroups.selected)
        selectedChanged = true
    }

    for (const link of newlinks) {
        if (typeof link.parent !== 'string' || link.parent.length === 0) {
            link.parent = data.linkgroups.selected
        }
        data[link._id] = link
    }

    if (selectedChanged) {
        initGroups(data)
    }

    const newsync = correctLinksOrder(data)

    storage.local.get().then((local) => {
        initblocks(newsync, local)
    })

    if (newlinks.length > 0 && typeof document !== 'undefined') {
        document.dispatchEvent(new CustomEvent('addon-group-command', { detail: { action: 'expand' } }))
        document.dispatchEvent(new Event('addon-links-added'))
    }

    return newsync
}

function addLinkFolder(ids: string[], title?: string, group?: string): LinkFolder[] {
    const titledom = document.getElementById('e-title') as HTMLInputElement
    const linktitle = title ?? titledom.value

    titledom.value = ''

    const blocks = [...document.querySelectorAll<HTMLElement>('.link')]
    const idsOnInterface = blocks.map((block) => block.id)
    const order = idsOnInterface.indexOf(ids[0])

    for (let i = 0; i < ids.length; i++) {
        const dom = document.getElementById(ids[i])
        const isFolder = dom?.classList.contains('link-folder')

        if (isFolder) {
            ids.splice(i, 1)
        }
    }

    return [
        {
            _id: `links${randomString(6)}`,
            folder: true,
            order: order,
            parent: group ?? '',
            title: linktitle,
        },
    ]
}

function updateLink({ id, title, icon, url, file }: UpdateLink, data: Sync): Sync {
    const titledom = document.querySelector<HTMLSpanElement>(`#${id} span`)
    const icondom = document.querySelector<HTMLImageElement>(`#${id} img`)
    const urldom = document.querySelector<HTMLAnchorElement>(`#${id} a`)

    const link = data[id] as Link | undefined

    if (!link) {
        return data
    }

    if (title !== undefined) {
        link.title = stringMaxSize(title, 64)
        if (titledom) {
            titledom.textContent = link.title
        }
    }

    if (isElem(link)) {
        if (icondom && icon) {
            const img = document.createElement('img')
            const currentSrc = icondom.src
            let url = getDefaultIcon(link.url)

            icondom.src = 'src/assets/interface/loading.svg'

            img.onload = () => {
                icondom.src = img.src
            }

            if (icon.type === 'auto') {
                icon.value = undefined
                img.src = url
            }

            if (icon.type === 'url') {
                if (icon.value && stringMaxSize(icon.value, 7500)) {
                    url = icon.value
                    img.src = url
                } else {
                    console.error(`There was a problem with this icon URL: ${icon.value}`)
                }
            }

            if (icon.type === 'file') {
                const currentIcon = link.icon
                const noNewOrCurrentFile = !file && !currentIcon?.value
                const noNewButHasCurrentFile = !file && (currentIcon?.type === 'file') && !!currentIcon?.value

                if (noNewOrCurrentFile) {
                    showAddonToast(
                        addonText(
                            '请先选择本地图标文件，已保留原图标',
                            'Please choose an icon file first — kept previous icon',
                        ),
                    )
                    icondom.src = currentSrc
                    return data
                }

                if (noNewButHasCurrentFile) {
                    icon = currentIcon
                    img.src = currentSrc
                }

                if (file) {
                    const prevIcon = link.icon
                    const prevUrl = link.url
                    url = id

                    storeIconFile(id, file).then((uri) => {
                        img.src = uri
                    }).catch((err) => {
                        console.info(err)
                        icondom.src = currentSrc
                        if (urldom) {
                            urldom.href = prevUrl
                        }
                        if (titledom) {
                            titledom.textContent = createTitle({ ...link, url: prevUrl })
                        }
                        void storage.sync.get(id).then((latest) => {
                            const current = latest[id] as Link | undefined
                            if (current && isElem(current)) {
                                current.icon = prevIcon
                                current.url = prevUrl
                                void storage.sync.set({ [id]: current })
                            }
                        })
                        showAddonToast(
                            addonText(
                                '图标文件无效或已损坏，已保留原图标',
                                'Invalid or corrupted icon file — kept previous icon',
                            ),
                        )
                    })
                }
            }

            link.icon = icon
        }

        if (url !== undefined) {
            const trimmed = stringMaxSize(url.trim(), 4096)
            const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
            const normalized = hasExplicitScheme
                ? trimmed
                : (trimmed.startsWith('localhost') || trimmed.startsWith('127.0.0.1'))
                ? `http://${trimmed}`
                : trimmed.length > 0
                ? `https://${trimmed}`
                : ''

            if (!isSafeHttpUrl(normalized)) {
                showAddonToast(
                    addonText(
                        '链接地址无效，仅支持 http:// 或 https:// 网址',
                        'Invalid link URL — only http:// and https:// are allowed',
                    ),
                )
            } else {
                link.url = normalized
                if (urldom) {
                    urldom.href = link.url
                }
                if (titledom) {
                    titledom.textContent = createTitle(link)
                }
            }
        }
    }

    data[id] = link

    return data
}

function concatFolders({ target, source }: MoveToFolder, data: Sync): Sync {
    const linktarget = data[target] as Link
    const linksource = data[source] as Link

    if (!(linktarget.folder && linksource.folder)) {
        return data
    }

    const sourceIds = getLinksInFolder(data, source).map(({ _id }) => _id)
    const targetIds = getLinksInFolder(data, target).map(({ _id }) => _id)
    const ids = [...targetIds, ...sourceIds]

    for (const [key, val] of Object.entries(data)) {
        if (isLink(val) === false) {
            continue
        }

        if (ids.includes(val._id) && !val.folder) {
            ;(data[key] as LinkElem).parent = target
            ;(data[key] as LinkElem).order = Date.now()
        }
    }

    delete data[source]
    initblocks(data)

    setTimeout(() => storage.sync.remove(source))

    return data
}

async function moveToFolder({ target, source }: MoveToFolder, data: Sync): Promise<Sync> {
    const isSourceElem = typeof (data[source] as LinkElem)?.url === 'string'
    const isTargetFolder = (data[target] as LinkFolder)?.folder === true

    if (isSourceElem && isTargetFolder) {
        const oldParent = String((data[source] as LinkElem).parent)
        ;(data[source] as LinkElem).parent = target
        ;(data[source] as LinkElem).order = Date.now()
        data = await removeEmptyFolders(data, [oldParent])
        initblocks(data)
    }

    return data
}

async function moveOutFolder({ ids, group }: { ids: string[]; group: string }, data: Sync): Promise<Sync> {
    // Get the current links in the target group to determine the next order
    const linksInGroup = getLinksInGroup(data, group)
    const maxOrder = linksInGroup.length > 0 ? Math.max(...linksInGroup.map((link) => link.order)) : -1

    const oldParents = ids.map((id) => String((data[id] as Link).parent))

    // Update each link's parent and order
    ids.forEach((id, index) => {
        ;(data[id] as Link).parent = group
        ;(data[id] as Link).order = maxOrder + index + 1
    })

    const correctdata = correctLinksOrder(await removeEmptyFolders(data, oldParents))
    initblocks(correctdata)
    return correctdata
}

// Empty folders must not exist: deletes the ones that just lost their last link
async function removeEmptyFolders(data: Sync, folderIds: string[], alreadyCleared = false): Promise<Sync> {
    let removedAny = false

    for (const folderId of new Set(folderIds)) {
        const folder = data[folderId]

        if (!(isLink(folder) && folder.folder)) {
            continue
        }

        if (getLinksInFolder(data, folderId).length > 0) {
            continue
        }

        const openGroup = document.querySelector<HTMLElement>(`.link-group[data-folder="${escapeAttrValue(folderId)}"]`)

        delete data[folderId]
        animateLinksRemove([folderId])
        removedAny = true

        // Folder is gone: leave its view so the next initblocks renders the tab
        if (openGroup) {
            openGroup.dataset.folder = ''
            openGroup.classList.remove('in-folder')
        }
    }

    if (removedAny && !alreadyCleared) {
        await storage.sync.clear() // sync.set only adds keys, so deleted folders are dropped by rewriting everything
    }

    return data
}

async function deleteLinks(ids: string[], data: Sync): Promise<Sync> {
    const parents: string[] = []

    for (const id of ids) {
        const link = data[id] as Link | undefined
        if (!link) {
            continue
        }

        if (link.parent !== undefined) {
            parents.push(String(link.parent))
        }

        if (link.folder) {
            for (const child of getLinksInFolder(data, link._id)) {
                delete data[child._id]
            }
        }

        if (isElem(link)) {
            if (link.icon?.type === 'file') {
                storage.local.remove(`x-icon-${id}`)
            }
        }

        delete data[id]
    }

    const wasInFolder = document.querySelector('.link-group.in-folder') !== null

    await storage.sync.clear()
    const correctdata = correctLinksOrder(await removeEmptyFolders(data, parents, true))
    animateLinksRemove(ids)

    if (wasInFolder && document.querySelector('.link-group.in-folder') === null) {
        initblocks(correctdata) // folder was dissolved, show the tab
    }

    return correctdata
}

function moveLinks(ids: string[], data: Sync): Sync {
    ids.forEach((id, i) => {
        ;(data[id] as Link).order = i
    })

    initblocks(data)
    return data
}

async function moveToGroup({ ids, target }: MoveToGroup, data: Sync): Promise<Sync> {
    const oldParents = ids.map((id) => String((data[id] as Link).parent))

    for (const id of ids) {
        ;(data[id] as Link).parent = target
        ;(data[id] as Link).order = Date.now()
    }

    const correctdata = correctLinksOrder(await removeEmptyFolders(data, oldParents))

    initblocks(correctdata)
    return correctdata
}

function refreshIcons(ids: string[], data: Sync): Sync {
    const unixDate = Date.now().toString()
    for (const id of ids) {
        const link = data[id] as LinkElem

        if (link?._id) {
            if (!link.icon || link.icon.type === 'auto') {
                clearDdgHostFailure(link.url)
                link.icon = { type: 'auto', value: undefined }
            } else if (link.icon.type === 'url' && link.icon.value) {
                try {
                    const parsed = new URL(link.icon.value)
                    parsed.searchParams.set('r', unixDate)
                    link.icon.value = parsed.href
                } catch {
                    link.icon.value = `${link.icon.value.split('?')[0]}?r=${unixDate}`
                }
            }

            data[id] = link
        }
    }

    initblocks(data)

    return data
}

function setOpenInNewTab(newtab: boolean, data: Sync): Sync {
    const anchors = document.querySelectorAll<HTMLAnchorElement>('.link a')

    for (const anchor of anchors) {
        if (newtab) {
            anchor.setAttribute('target', '_blank')
        } else {
            anchor.removeAttribute('target')
        }
    }

    data.linknewtab = newtab

    return data
}

async function setLinkStyle(styles: { style?: string; titles?: boolean; backgrounds?: boolean }): Promise<void> {
    const style = styles.style ?? 'large'
    const { titles } = styles
    const { backgrounds } = styles
    const wasText = domlinkblocks?.className.includes('text')
    const currentRow = Number.parseInt(document.documentElement.style.getPropertyValue('--links-row') || '6', 10)

    if (styles.style && isLinkStyle(style)) {
        domlinkblocks.classList.remove('large', 'medium', 'small', 'inline', 'text')
        domlinkblocks.classList.add(style)
        initRows(currentRow, style)
    }

    if (typeof titles === 'boolean') {
        document.getElementById('b_showtitles')?.classList?.toggle('on', titles)
        domlinkblocks.classList.toggle('titles', titles)
        const activeStyle = [...domlinkblocks.classList].filter(isLinkStyle)[0] ?? 'large'
        initRows(currentRow, activeStyle)
    }

    if (typeof backgrounds === 'boolean') {
        document.getElementById('b_showbackgrounds')?.classList?.toggle('on', backgrounds)
        domlinkblocks.classList.toggle('backgrounds', backgrounds)
    }

    const data = await storage.sync.get()

    if (styles.style && isLinkStyle(style)) {
        data.linkstyle = style
        storage.sync.set({ linkstyle: style })

        // remove from DOM to re-draw icons
        if (wasText) {
            for (const el of document.querySelectorAll('#link-list li') ?? []) {
                el.remove()
            }
        }

        initRows(data.linksrow, style)
        initblocks(data)
    }

    if (typeof titles === 'boolean') {
        data.linktitles = titles
        storage.sync.set({ linktitles: titles })
    }

    if (typeof backgrounds === 'boolean') {
        data.linkbackgrounds = backgrounds
        storage.sync.set({ linkbackgrounds: backgrounds })
    }
}

function setRadius(radius: string | number): void {
    document.documentElement.style.setProperty('--link-outer-radius', `${radius}em`)
}

function setRows(row: string): void {
    const style = [...domlinkblocks.classList].filter(isLinkStyle)[0] ?? 'large'
    const val = Number.parseInt(row ?? '6')
    initRows(val, style)
    eventDebounce({ linksrow: row })
}

// Helpers

export function validateLink(title: string, url: string, parent?: string): LinkElem {
    const trimmed = stringMaxSize(url.trim(), 4096)
    const lower = trimmed.toLowerCase()
    const isConfig = lower.startsWith('about:') || lower.startsWith('chrome://') || lower.startsWith('edge://')
    const isLocalhost = lower.startsWith('localhost') || lower.startsWith('127.0.0.1')
    const hasExplicitScheme = /^[a-z][a-z0-9+.-]*:/.test(lower)

    let normalized = '#'
    if (isConfig) {
        normalized = `#${trimmed}`
    } else if (isLocalhost) {
        normalized = `http://${trimmed}`
    } else if (hasExplicitScheme) {
        normalized = isSafeHttpUrl(trimmed) ? trimmed : '#'
    } else if (trimmed.length > 0) {
        normalized = `https://${trimmed}`
    }

    if (!normalized.startsWith('#') && !isSafeHttpUrl(normalized)) {
        normalized = '#'
    }

    return {
        _id: `links${randomString(6)}`,
        parent,
        order: Date.now(), // big number
        title: stringMaxSize(title, 64),
        url: normalized,
    }
}

function animateLinksRemove(ids: string[]): void {
    for (const id of ids) {
        document.getElementById(id)?.classList.add('removed')
        setTimeout(() => document.getElementById(id)?.remove(), 600)
    }
}

function correctLinksOrder(data: Sync): Sync {
    const allLinks = Object.values(data).filter((val) => isLink(val)) as Link[]
    const folderIds = allLinks.filter((link) => link.folder).map(({ _id }) => _id)

    for (const folderId of folderIds) {
        const linksInFolder = getLinksInFolder(data, folderId)

        for (const [i, link] of linksInFolder.entries()) {
            link.order = i
            data[link._id]
        }
    }

    for (const group of data.linkgroups.groups) {
        const linksInGroup = getLinksInGroup(data, group)

        for (const [i, link] of linksInGroup.entries()) {
            link.order = i
            data[link._id]
        }
    }

    return data
}

function getIconFromLinkElem(link: LinkElem): string {
    if (!link.icon?.value || link.icon.type === 'auto') {
        return getDefaultIcon(link.url)
    }

    if (link.icon.type === 'file') {
        return link._id
    }

    try {
        const host = new URL(link.icon.value).hostname.toLowerCase()
        if (host === 'bonjourr.fr' || host.endsWith('.bonjourr.fr')) {
            return getDefaultIcon(link.url)
        }
    } catch {
        // Non-URL custom icon values fall through as-is
    }

    return link.icon.value
}

function isLinkStyle(s: string): s is Sync['linkstyle'] {
    return ['large', 'medium', 'small', 'inline', 'text'].includes(s)
}

function openLinksWithKeyboard(advanced: Advanced, event: KeyboardEvent): void {
    if (isTypingTarget(event.target) || !advanced.altMode) return

    const { altKey, ctrlKey, metaKey } = event
    if (!altKey || ctrlKey || metaKey) return

    const link = getKeyboardLink(event)
    if (!link) return

    event.preventDefault()

    if (link.classList.contains('link-folder')) {
        folderClick(event, link)
    } else {
        link.classList.add('clicking')
        link.querySelector('a')?.click()
    }
}

function getKeyboardLink(event: KeyboardEvent): HTMLLIElement | undefined {
    const codeNumber = parseInt(event.code.replace('Digit', '').replace('Numpad', ''))

    if (isNaN(codeNumber)) return

    const links = document.querySelectorAll<HTMLLIElement>('.link')
    return links[codeNumber - 1]
}

function removeLinkClicking(event: KeyboardEvent): void {
    const link = getKeyboardLink(event)
    link?.classList.remove('clicking')
}

// no way to do this in CSS with the pinned groups :(
export function limitAltableLinks(): void {
    const links = document.querySelectorAll<HTMLElement>('#linkblocks .link')

    links.forEach((link, i) => {
        link.classList.toggle('no-alt', i >= 9)
    })
}
