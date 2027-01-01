import { applyBackground } from './index.ts'
import { getBuiltinDaylightList } from './builtin.ts'
import { daylightPeriod, needsChange } from '../../shared/time.ts'
import { stringMaxSize } from '../../shared/generic.ts'
import { storage } from '../../storage.ts'
import { showAddonToast } from '../../addons/addon-toast.ts'
import { addonText } from '../../addons/addon-i18n.ts'

import type { BackgroundUrl, BackgroundUrlState, Local } from '../../../types/local.ts'
import type { Background, BackgroundImage } from '../../../types/shared.ts'
import type { EditorOptions, PrismEditor } from 'prism-code-editor'
import type { Backgrounds } from '../../../types/sync.ts'

type UrlInfos = {
    state: BackgroundUrlState
    format: 'image' | 'video'
    duration?: number
    needsProxy: boolean
}

let globalUrlValue = ''
let backgroundUrlsEditor: PrismEditor

export function urlsCacheControl(backgrounds: Backgrounds, local: Local, needNew?: boolean): void {
    const urls = lastUsedValidUrls(local.backgroundUrls)

    if (urls.length === 0) {
        const mediaWrapper = document.getElementById('background-media')
        const wrapper = document.getElementById('background-wrapper')
        const hasRenderedMedia = (mediaWrapper?.childElementCount ?? 0) > 0
        const isSolidColor = wrapper?.getAttribute('data-type') === 'color'
        if (!hasRenderedMedia && !isSolidColor) {
            wrapper?.setAttribute('data-type', 'images')
            applyBackground(getBuiltinDaylightList(daylightPeriod())[0])
        }
        return
    }

    const url = urls[0]
    const freq = backgrounds.frequency
    const metadata = local.backgroundUrls[url]
    const lastUsed = new Date(metadata.lastUsed).getTime()

    needNew ??= needsChange(freq, lastUsed)

    if (urls.length > 1 && needNew) {
        urls.shift()

        const rand = Math.floor(Math.random() * urls.length)
        const url = urls[rand]
        const now = new Date().toString()
        const metadata = local.backgroundUrls[url]

        applyBackground(urlAsBackgroundMedia(url, metadata))
        local.backgroundUrls[url].lastUsed = now
        storage.local.set(local)
        return
    }

    applyBackground(urlAsBackgroundMedia(url, metadata))
}

export function lastUsedValidUrls(metadatas: Local['backgroundUrls']): string[] {
    const getTime = (item: BackgroundUrl) => new Date(item.lastUsed).getTime()
    const entries = Object.entries(metadatas ?? {})

    const sortedUrls = entries.toSorted((a, b) => getTime(b[1]) - getTime(a[1]))
    const validOnly = sortedUrls.filter(([_, metadata]) => metadata.state === 'OK')
    const urls = validOnly.map(([url, _]) => url)

    return urls
}

function urlAsBackgroundMedia(url: string, metadata: BackgroundUrl): Background {
    if (metadata.format === 'video') {
        return {
            format: 'video',
            duration: metadata.duration ?? 8,
            page: '',
            username: '',
            urls: {
                full: url,
                small: url,
            },
        }
    }

    return {
        format: 'image',
        page: '',
        username: '',
        urls: {
            full: url,
            small: url,
        },
    }
}

export function getUrlsAsCollection(local: Local): [string[], BackgroundImage[]] {
    const entries = Object.entries(local.backgroundUrls ?? {})
    const working = entries.filter((entry) => entry[1].state === 'OK')
    const sorted = working.toSorted((a, b) => new Date(a[1].lastUsed).getTime() - new Date(b[1].lastUsed).getTime())
    const urls = sorted.map(([key]) => key)

    return [
        urls,
        urls.map((url) => ({
            format: 'image',
            page: '',
            username: '',
            urls: {
                full: url,
                medium: url,
                small: url,
            },
        })),
    ]
}

// Editor

export async function initUrlsEditor(backgrounds: Backgrounds, local: Local): Promise<void> {
    globalUrlValue = backgrounds.urls

    const { createBackgroundUrlsEditor } = await import('../csseditor.ts')

    const options: EditorOptions = {
        language: 'uri',
        value: backgrounds.urls,
    }

    backgroundUrlsEditor = createBackgroundUrlsEditor(options)

    const tabCommand = backgroundUrlsEditor.keyCommandMap.Tab

    backgroundUrlsEditor.textarea.id = 'background-urls-editor-textarea'
    backgroundUrlsEditor.textarea.maxLength = 8080
    backgroundUrlsEditor.textarea.placeholder = 'https://picsum.photos/200\n'

    backgroundUrlsEditor.on('update', (value) => {
        toggleUrlsButton(globalUrlValue, stringMaxSize(value, 8080))
    })

    backgroundUrlsEditor.keyCommandMap.Tab = (e, selection, value) => {
        if (document.body.matches('.tabbing')) {
            return false
        }

        return tabCommand?.(e, selection, value)
    }

    for (const [url, { state }] of Object.entries(local.backgroundUrls ?? {})) {
        highlightUrlsEditorLine(url, state)
    }
}

function highlightUrlsEditorLine(url: string, state: BackgroundUrlState): void {
    const lines = backgroundUrlsEditor.wrapper.querySelectorAll('.pce-line')
    const line = lines.values().find((l) => l.textContent === `${url}\n`)
    const noContent = !line?.textContent?.replace('\n', '')
    const lineState = noContent ? 'NONE' : state

    line?.classList.toggle('loading', lineState === 'LOADING')
    line?.classList.toggle('error', lineState === 'NOT_MEDIA')
    line?.classList.toggle('good', lineState === 'OK')
    line?.classList.toggle('warn', lineState === 'CANT_REACH' || lineState === 'NOT_URL')
}

export function toggleUrlsButton(storage: string, value: string): void {
    const button = document.querySelector<HTMLButtonElement>('#b_background-urls')

    if (storage === value) {
        button?.setAttribute('disabled', '')
    } else {
        button?.removeAttribute('disabled')
    }
}

export async function applyUrls(backgrounds: Backgrounds): Promise<void> {
    const editorValue = backgroundUrlsEditor.value
    const candidateUrls = buildBackgroundUrls(parseUrlList(editorValue), 'NONE')
    const local = await storage.local.get('backgroundUrls')
    const prevBackgroundUrls = local.backgroundUrls

    toggleUrlsButton('osef', 'osef')
    await checkUrlInfos(candidateUrls, backgrounds, editorValue, prevBackgroundUrls)
}

export function parseUrlList(urls: string): string[] {
    return urls
        .split('\n')
        .map((url) => url.trim())
        .filter((url) => url.startsWith('http'))
}

export function buildBackgroundUrls(urls: string[], initialState: BackgroundUrlState = 'OK'): Local['backgroundUrls'] {
    const backgroundUrls: Local['backgroundUrls'] = {}

    for (const url of urls) {
        backgroundUrls[url] = {
            lastUsed: new Date().toString(),
            format: formatFromFileExt(url),
            state: initialState,
        }
    }

    return backgroundUrls
}

function probeImageLoad(url: string, timeoutMs = 6000): Promise<boolean> {
    return new Promise((resolve) => {
        const img = new Image()
        let done = false
        const finish = (ok: boolean): void => {
            if (done) return
            done = true
            clearTimeout(timer)
            img.onload = null
            img.onerror = null
            resolve(ok)
        }
        const timer = setTimeout(() => finish(false), timeoutMs)
        img.onload = () => finish(true)
        img.onerror = () => finish(false)
        img.src = url
    })
}

async function checkUrlInfos(
    backgroundUrls: Local['backgroundUrls'],
    backgrounds: Backgrounds,
    editorValue: string,
    prevBackgroundUrls?: Local['backgroundUrls'],
): Promise<void> {
    const entries = Object.entries(backgroundUrls ?? {})

    for (const [url] of entries) {
        highlightUrlsEditorLine(url, 'LOADING')
    }

    for (const [url, item] of entries) {
        const infos = await getUrlInfos(url)

        item.state = infos.state
        item.format = infos.format
        item.duration = infos.duration
        backgroundUrls[url] = item

        highlightUrlsEditorLine(url, item.state)
    }

    const validUrls = lastUsedValidUrls(backgroundUrls)
    if (validUrls.length > 0) {
        globalUrlValue = backgrounds.urls = editorValue
        storage.local.set({ backgroundUrls })
        storage.sync.set({ backgrounds })

        const local = await storage.local.get()
        const wrapper = document.getElementById('background-wrapper')
        wrapper?.setAttribute('data-type', 'urls')
        wrapper?.classList.remove('hidden')
        urlsCacheControl(backgrounds, { ...local, backgroundUrls }, true)
        return
    }

    if (entries.length === 0) {
        globalUrlValue = backgrounds.urls = editorValue
        storage.local.set({ backgroundUrls: {} })
        storage.sync.set({ backgrounds })
        return
    }

    // All candidate URLs failed: keep previous backgroundUrls and rendered wallpaper intact
    if (prevBackgroundUrls !== undefined) {
        storage.local.set({ backgroundUrls: prevBackgroundUrls })
    }
    toggleUrlsButton(globalUrlValue, editorValue)
    showAddonToast(
        addonText(
            '无法加载自定义壁纸链接，已保留原壁纸',
            'Could not load custom wallpaper URL — kept previous wallpaper',
        ),
    )
}

async function getUrlInfos(item: string): Promise<UrlInfos> {
    const isVideo = () => type.includes('video/')
    const isMedia = () => type.startsWith('video/') || type.startsWith('image/')

    const infos: UrlInfos = {
        'format': formatFromFileExt(item),
        'state': 'NONE',
        'needsProxy': false,
    }

    let type = ''
    let resp: Response
    let url: URL

    // 1. Check URL validity first

    try {
        url = new URL(item)
    } catch (_) {
        infos.state = 'NOT_URL'
        return infos
    }

    // 2a. Try to load content directly with fetch (reads content-type & video metadata)

    let directOk = false
    try {
        resp = await fetch(url)
        type = resp.headers.get('content-type') ?? ''

        if (isMedia()) {
            infos.state = 'OK'
            directOk = true
        } else {
            infos.state = 'NOT_MEDIA'
            return infos
        }
    } catch (_) {
        // Try direct browser <img> load so non-CORS image URLs work without any external proxy
        if (infos.format === 'image' && await probeImageLoad(item)) {
            infos.state = 'OK'
            return infos
        }

        infos.state = 'CANT_REACH'
        return infos
    }

    if (!directOk) {
        infos.state = 'CANT_REACH'
        return infos
    }

    // 3. Find correct media format

    if (isVideo()) {
        infos.format = 'video'
    } else {
        infos.format = 'image'
    }

    // 4. If video detected, retrieve duration

    if (infos.format === 'video') {
        const video = document.createElement('video')

        try {
            infos.duration = await new Promise((resolve, reject) => {
                const timer = setTimeout(() => reject(new Error('video metadata timeout')), 5000)
                video.onloadedmetadata = () => {
                    clearTimeout(timer)
                    resolve(Math.floor(video.duration))
                }
                video.onerror = () => {
                    clearTimeout(timer)
                    reject(new Error('video metadata error'))
                }
                video.src = item
            })
        } catch {
            infos.state = 'CANT_REACH'
            return infos
        }

        if (!infos.duration) {
            infos.state = 'LOADING'
            return infos
        }
    }

    // 4. Return infos

    return infos
}

function formatFromFileExt(url: string): 'image' | 'video' {
    url = url.trimEnd()

    if (url.endsWith('mp4') || url.endsWith('webm')) {
        return 'video'
    } else {
        return 'image'
    }
}
