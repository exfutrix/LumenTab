import { applyUrls, getUrlsAsCollection, initUrlsEditor, lastUsedValidUrls, urlsCacheControl } from './urls.ts'
import { getBuiltinDaylightList } from './builtin.ts'
import { getCuratedPicsumList } from './picsum.ts'
import { isOnlineEnhanceEnabled } from '../../addons/addon-store.ts'
import { handleBackgroundActions, initBackgroundActionsEvents } from '../contextmenu.ts'
import { toggleCredits, updateCredits } from './credits.ts'
import { TEXTURE_RANGES } from './textures.ts'
import { PROVIDERS } from './providers.ts'
import {
    addLocalBackgrounds,
    initFilesSettingsOptions,
    lastUsedBackgroundFiles,
    localFilesCacheControl,
    mediaFromFiles,
    setCurrentVideo,
} from './local.ts'

import { colorInput, turnRefreshButton, webkitRangeTrackColor } from '../../shared/dom.ts'
import { daylightPeriod, needsChange, userDate } from '../../shared/time.ts'
import { networkForm } from '../../shared/form.ts'
import { rgbToHex } from '../../shared/generic.ts'
import { debounce } from '../../utils/debounce.ts'
import { storage } from '../../storage.ts'

import type { Background, BackgroundImage, BackgroundVideo, Frequency } from '../../../types/shared.ts'
import type { Backgrounds, Sync } from '../../../types/sync.ts'
import type { Local } from '../../../types/local.ts'

type BackgroundSize = 'full' | 'small'

interface CollectionGetReturn {
    images: () => BackgroundImage[]
    videos: () => BackgroundVideo[]
}

interface CollectionSetReturn {
    fromList: (list: Background[]) => Local
    fromApi: (json: Record<string, Background[]>) => Local
}

interface BackgroundUpdate {
    freq?: string
    type?: string
    blur?: string
    blurenter?: true
    color?: string
    query?: SubmitEvent
    files?: FileList | null
    bright?: string
    fadein?: string
    refresh?: Event
    urlsapply?: true
    texture?: string
    provider?: string
    texturecolor?: string
    texturesize?: string
    textureopacity?: string
    mute?: boolean
}

const propertiesUpdateDebounce = debounce(filtersUpdate, 600)
const colorUpdateDebounce = debounce(solidUpdate, 600)
const fadeinPreviewDebounce = debounce(previewFadein, 200)
let fadeinTimeout: ReturnType<typeof setTimeout>

const formBackgroundUserColl = networkForm('f_background-user-coll')
const formBackgroundUserSearch = networkForm('f_background-user-search')

export function backgroundsInit(sync: Sync, local: Local, init?: true): void {
    if (init) {
        // Rush background opacity to reduce black frames
        const type = sync.backgrounds.type
        const isColor = type === 'color'
        const noFadeIn = sync.backgrounds.fadein === 0
        const wrapper = document.getElementById('background-wrapper')

        if (isColor || noFadeIn) {
            wrapper?.classList.remove('hidden')
        }

        // <!> To clean up
        const pauseButton = document.getElementById('b_interface-background-pause')
        const isPaused = sync.backgrounds.frequency === 'pause'
        pauseButton?.classList.toggle('paused', isPaused)

        initBackgroundActionsEvents()

        document.addEventListener('visibilitychange', pauseVideoOnVisibilityChange)
    }

    toggleCredits(sync.backgrounds)
    applyFilters(sync.backgrounds)
    applyTexture(sync.backgrounds.texture)
    handleBackgroundActions(sync.backgrounds)
    const wrapper = document.getElementById('background-wrapper')
    const hasValidUrls = sync.backgrounds.type === 'urls' && lastUsedValidUrls(local.backgroundUrls).length > 0
    const keepPriorBg = sync.backgrounds.type === 'urls' && !hasValidUrls &&
        (wrapper?.getAttribute('data-type') === 'color' ||
            (document.getElementById('background-media')?.childElementCount ?? 0) > 0)
    if (!keepPriorBg) {
        wrapper?.setAttribute('data-type', sync.backgrounds.type)
    }

    switch (sync.backgrounds.type) {
        case 'files': {
            localFilesCacheControl(sync.backgrounds, local)
            break
        }
        case 'urls': {
            urlsCacheControl(sync.backgrounds, local)
            break
        }
        case 'color': {
            applyBackground(sync.backgrounds.color)
            break
        }
        default: {
            backgroundCacheControl(sync.backgrounds, local).then(() => {
                preloadNextDaylightPeriod(sync.backgrounds, local)
            })
        }
    }
}

// 	Storage update

export async function backgroundUpdate(update: BackgroundUpdate): Promise<void> {
    const data = await storage.sync.get('backgrounds')
    const local = await storage.local.get()

    if (update.blurenter) {
        blurResolutionControl(data, local)
        return
    }

    if (update.blur !== undefined) {
        applyFilters({ blur: Number.parseFloat(update.blur) })
        propertiesUpdateDebounce({ blur: Number.parseFloat(update.blur) })
        return
    }

    if (update.bright !== undefined) {
        applyFilters({ bright: Number.parseFloat(update.bright) })
        propertiesUpdateDebounce({ bright: Number.parseFloat(update.bright) })
        return
    }

    if (update.fadein !== undefined) {
        applyFilters({ fadein: Number.parseInt(update.fadein) })
        propertiesUpdateDebounce({ fadein: Number.parseFloat(update.fadein) })
        fadeinPreviewDebounce(Number.parseFloat(update.fadein))
        return
    }

    if (isBackgroundType(update.type)) {
        data.backgrounds.type = update.type
        storage.sync.set({ backgrounds: data.backgrounds })
        createProviderSelect(data.backgrounds)
        handleBackgroundOptions(data.backgrounds)
        backgroundsInit(data, local)
        return
    }

    if (isFrequency(update.freq)) {
        data.backgrounds.frequency = update.freq

        if (update.freq === 'pause') {
            const type = data.backgrounds.type

            if (type === 'images') {
                const collection = getCollection(data.backgrounds, local).images()
                data.backgrounds.pausedImage = collection[0]
            }
            if (type === 'videos') {
                const collection = getCollection(data.backgrounds, local).videos()
                data.backgrounds.pausedVideo = collection[0]
            }
            if (type === 'urls') {
                const [_, list] = getUrlsAsCollection(local)
                if (list.length > 0) {
                    data.backgrounds.pausedUrl = list[0].urls.full
                }
            }
        }

        storage.sync.set({ backgrounds: data.backgrounds })
        handleBackgroundOptions(data.backgrounds)
    }

    if (update.refresh) {
        switch (data.backgrounds.type) {
            case 'files': {
                localFilesCacheControl(data.backgrounds, local, true)
                break
            }
            case 'urls': {
                urlsCacheControl(data.backgrounds, local, true)
                break
            }
            case 'images':
            case 'videos': {
                backgroundCacheControl(data.backgrounds, local, true)
                break
            }
        }

        turnRefreshButton(update.refresh, true)
    }

    if (update.color) {
        colorInput('solid-background', update.color)
        applyBackground(update.color)
        colorUpdateDebounce(update.color)
    }

    if (update.urlsapply) {
        applyUrls(data.backgrounds)
    }

    if (update.files) {
        addLocalBackgrounds(update.files, local)
    }

    if (update.mute !== undefined) {
        data.backgrounds.mute = update.mute
        storage.sync.set({ backgrounds: data.backgrounds })
    }

    // Textures

    if (update.texturecolor !== undefined) {
        data.backgrounds.texture ??= { type: 'none' }
        data.backgrounds.texture.color = update.texturecolor
        propertiesUpdateDebounce({ texture: data.backgrounds.texture })
        colorInput('texture-color', update.texturecolor)
        applyTexture(data.backgrounds.texture)
    }

    if (update.textureopacity !== undefined) {
        data.backgrounds.texture ??= { type: 'none' }
        data.backgrounds.texture.opacity = Number.parseFloat(update.textureopacity)
        propertiesUpdateDebounce({ texture: data.backgrounds.texture })
        applyTexture(data.backgrounds.texture)
    }

    if (update.texturesize !== undefined) {
        data.backgrounds.texture ??= { type: 'none' }
        data.backgrounds.texture.size = Number.parseInt(update.texturesize)
        propertiesUpdateDebounce({ texture: data.backgrounds.texture })
        applyTexture(data.backgrounds.texture)
    }

    if (isBackgroundTexture(update.texture)) {
        data.backgrounds.texture ??= { type: 'none' }
        data.backgrounds.texture.type = update.texture
        storage.sync.set({ backgrounds: data.backgrounds })
        handleBackgroundOptions(data.backgrounds)
        applyTexture(data.backgrounds.texture)
    }

    document.dispatchEvent(
        new CustomEvent('updateSettingsBeforeInit', {
            detail: {
                key: 'backgrounds',
                value: data.backgrounds,
            },
        }),
    )

    // Images & Videos only

    switch (data.backgrounds.type) {
        case 'files':
        case 'urls':
        case 'color': {
            return
        }

        default:
    }

    if (update.provider) {
        data.backgrounds[data.backgrounds.type] = update.provider
        storage.sync.set({ backgrounds: data.backgrounds })
        handleBackgroundOptions(data.backgrounds)

        const isNotEmpty = local.backgroundCollections[update.provider]?.length > 0
        const isDefault = update.provider.includes('bonjourr')

        if (isNotEmpty || isDefault) {
            backgroundCacheControl(data.backgrounds, local)
        }
    }

    if (update.query !== undefined) {
        const collectionName = data.backgrounds[data.backgrounds.type]
        const target = update.query.target as HTMLElement
        const input = target.querySelector<HTMLInputElement>('input')
        let query = input?.value ?? ''

        // 0. extract unsplash collection from URL

        const isCorrectCollection = collectionName === 'unsplash-images-collections'
        const startsWithUrl = query.startsWith('https://unsplash.com/collections/')
        if (isCorrectCollection && startsWithUrl) {
            query = query.replace('https://unsplash.com/collections/', '').split('/')[0]
        }

        // 1. Save query

        local.backgroundCollections[collectionName] = []
        data.backgrounds.queries[collectionName] = query
        storage.sync.set({ backgrounds: data.backgrounds })

        // 2. Handle empty query

        if (query === '') {
            storage.local.set({ backgroundCollections: local.backgroundCollections })

            formBackgroundUserColl.accept('')
            formBackgroundUserSearch.accept('')
            removeBackgrounds()

            return
        }

        formBackgroundUserColl.load()
        formBackgroundUserSearch.load()

        handleBackgroundOptions(data.backgrounds)
        await backgroundCacheControl(data.backgrounds, local)

        formBackgroundUserColl.accept(collectionName)
        formBackgroundUserSearch.accept(collectionName)
    }
}

export async function filtersUpdate({ blur, bright, fadein, texture }: Partial<Backgrounds>): Promise<void> {
    const data = await storage.sync.get('backgrounds')

    if (blur !== undefined) {
        data.backgrounds.blur = blur
    }
    if (bright !== undefined) {
        data.backgrounds.bright = bright
    }
    if (fadein !== undefined) {
        data.backgrounds.fadein = fadein
    }
    if (texture !== undefined) {
        data.backgrounds.texture = texture
    }

    storage.sync.set({ backgrounds: data.backgrounds })
}

async function solidUpdate(value: string): Promise<void> {
    const data = await storage.sync.get('backgrounds')
    data.backgrounds.color = value
    storage.sync.set({ backgrounds: data.backgrounds })
}

function previewFadein(ms: number): void {
    const wrapper = document.getElementById('background-wrapper')
    const setOpacity = (val: number) => wrapper?.setAttribute('style', `opacity: ${val}`)

    clearTimeout(fadeinTimeout)
    fadeinTimeout = setTimeout(() => setOpacity(1), ms)
    setOpacity(0)
}

//	Cache & network

async function backgroundCacheControl(backgrounds: Backgrounds, local: Local, needNew?: boolean): Promise<void> {
    if (backgrounds.type === 'color') {
        return
    }

    // 1. Find correct list to use

    let list: BackgroundVideo[] | BackgroundImage[] = []

    switch (backgrounds.type) {
        case 'images': {
            const useOnline = isOnlineEnhanceEnabled() && navigator.onLine
            const cachedList = getCollection(backgrounds, local).images()
            if (useOnline) {
                const onlyPicsum = cachedList.length > 0 &&
                    cachedList.every((img) => img.urls?.full?.startsWith('https://picsum.photos/'))
                list = onlyPicsum ? cachedList : getCuratedPicsumList(true)
            } else {
                const builtinList = getBuiltinDaylightList(daylightPeriod())
                const onlyBuiltin = cachedList.length > 0 &&
                    cachedList.every((img) => img.urls?.full?.startsWith('src/assets/wallpapers/'))
                list = onlyBuiltin ? cachedList : builtinList
            }
            break
        }

        case 'videos':
            list = getCollection(backgrounds, local).videos()
            break

        default:
    }

    // 2. Control change for specified list

    const lastTime = new Date(local.backgroundLastChange ?? '01/01/1971').getTime()
    const isPaused = backgrounds.frequency === 'pause'
    const isPreloading = localStorage.backgroundPreloading === 'true'

    needNew ??= needsChange(backgrounds.frequency, lastTime)

    if (backgrounds.type === 'images' && list.length === 0) {
        list = isOnlineEnhanceEnabled() && navigator.onLine
            ? getCuratedPicsumList(true)
            : getBuiltinDaylightList(daylightPeriod())
    }

    if (list.length === 0 && backgrounds.type !== 'images') {
        const json = await fetchNewBackgrounds(backgrounds)

        if (json) {
            const newlocal = setCollection(backgrounds, local).fromApi(json)
            const newcoll = getCollection(backgrounds, newlocal)

            newlocal.backgroundLastChange = userDate().toString()
            storage.local.set(newlocal)

            list = newcoll.videos()

            preloadBackground(list[1])
        }
    }

    if (isPreloading && !needNew) {
        if (list.length > 0) {
            applyBackground(list[0])
            preloadBackground(list[1])
            publishUpcomingBackgrounds(list.slice(1, 4))
            return
        }
        localStorage.removeItem('backgroundPreloading')
    }

    if (!needNew && isPaused) {
        if (backgrounds.pausedImage && backgrounds.type === 'images') {
            applyBackground(backgrounds.pausedImage)
            publishUpcomingBackgrounds(list.slice(1, 4))
            return
        }
        if (backgrounds.pausedVideo && backgrounds.type === 'videos') {
            applyBackground(backgrounds.pausedVideo)
            publishUpcomingBackgrounds(list.slice(1, 4))
            return
        }
    }

    if (list.length === 0) {
        if (!document.getElementById('background-media')?.childElementCount) {
            const fallbackColor = backgrounds.color || '#185A63'
            const wrapper = document.getElementById('background-wrapper')
            wrapper?.setAttribute('data-type', 'color')
            wrapper?.classList.remove('hidden')
            document.documentElement.style.setProperty('--average-color', fallbackColor)
            applyBackground(fallbackColor)
        }
        return
    }

    if (!needNew) {
        applyBackground(list[0])
        publishUpcomingBackgrounds(list.slice(1, 4))
        return
    }

    if (backgrounds.type === 'images' && list.length <= 2) {
        const useOnline = isOnlineEnhanceEnabled() && navigator.onLine
        if (useOnline) {
            const currentFull = (list[0] as BackgroundImage | undefined)?.urls?.full
            const nextFull = (list[1] as BackgroundImage | undefined)?.urls?.full
            const fresh = getCuratedPicsumList(true).filter((img) =>
                img.urls.full !== currentFull && img.urls.full !== nextFull
            )
            const head = list.length > 1 ? [list[1] as BackgroundImage] : []
            list = [...head, ...fresh]
        } else {
            // Built-in set is finite: rebuild the rotation instead of getting stuck on the last item
            const full = getBuiltinDaylightList(daylightPeriod())
            const key = (img?: BackgroundImage | BackgroundVideo) => (img as BackgroundImage | undefined)?.urls?.full
            const currentIdx = full.findIndex((img) => key(img) === key(list[0]))
            const nextIdx = list.length > 1
                ? full.findIndex((img) => key(img) === key(list[1]))
                : (currentIdx + 1) % full.length
            const start = nextIdx >= 0 ? nextIdx : 0
            list = [...full.slice(start), ...full.slice(0, start)]
        }
    } else if (list.length > 1) {
        list.shift()
    }

    if (backgrounds.frequency === 'pause') {
        if (backgrounds.type === 'images') {
            backgrounds.pausedImage = list[0] as BackgroundImage
        }
        if (backgrounds.type === 'videos') {
            backgrounds.pausedVideo = list[0] as BackgroundVideo
        }
        storage.sync.set({ backgrounds })
    }

    if (list.length > 1) {
        let newlocal = local

        preloadBackground(list[1])
        publishUpcomingBackgrounds(list.slice(1, 4))

        newlocal = setCollection(backgrounds, local).fromList(list)
        newlocal.backgroundLastChange = userDate().toString()
        storage.local.set(newlocal)
    }

    // 3. Apply image and get a new set of images if needed

    applyBackground(list[0])

    if (list.length === 1 && backgrounds.type === 'images') {
        list = isOnlineEnhanceEnabled() && navigator.onLine
            ? getCuratedPicsumList(true)
            : getBuiltinDaylightList(daylightPeriod())
    } else if (list.length === 1 && navigator.onLine) {
        const json = await fetchNewBackgrounds(backgrounds)

        if (json) {
            const newlocal = setCollection(backgrounds, local).fromApi(json)
            const newcoll = getCollection(backgrounds, newlocal)
            const newlist = backgrounds.type === 'images' ? newcoll.images() : newcoll.videos()

            preloadBackground(newlist[0])
            preloadBackground(newlist[1])
            publishUpcomingBackgrounds(newlist.slice(0, 3))

            storage.local.set({ backgroundCollections: newlocal.backgroundCollections })
        }
    }
}

function fetchNewBackgrounds(backgrounds: Backgrounds): Promise<Record<string, Background[]> | undefined> {
    switch (backgrounds.type) {
        case 'files':
        case 'urls':
        case 'color': {
            throw new Error('Can only fetch with "images" or "videos" type')
        }

        default:
    }

    // Built-in local Daylight images replace the upstream bonjourr.fr wallpaper service.
    return Promise.resolve(undefined)
}

function findCollectionName(backgrounds: Backgrounds, local: Local): string {
    switch (backgrounds.type) {
        case 'files':
        case 'urls':
        case 'color': {
            throw new Error('Only collection names with "images" or "videos" type')
        }

        default:
    }

    const { frequency, type, pausedImage, pausedVideo } = backgrounds
    const isPausedOnImage = type === 'images' && frequency === 'pause' && pausedImage
    const isPausedOnVideo = type === 'videos' && frequency === 'pause' && pausedVideo

    if (isPausedOnImage) {
        return getCollectionNameFromMedia(pausedImage, local)
    }
    if (isPausedOnVideo) {
        return getCollectionNameFromMedia(pausedVideo, local)
    }

    const collectionName = backgrounds[type]
    const isDaylight = collectionName.includes('daylight')

    if (isDaylight) {
        const period = daylightPeriod(userDate().getTime())
        return `${collectionName}-${period}`
    }

    return collectionName
}

function getCollectionNameFromMedia(media: Background, local: Local): string {
    const collMap = new Map()

    // Flatten collections to a "url => coll" map

    for (const [coll, medias] of Object.entries(local.backgroundCollections ?? {})) {
        for (const media of medias) {
            collMap.set(media.urls.full, coll)
        }
    }

    return collMap.get(media.urls.full)
}

function getCollection(backgrounds: Backgrounds, local: Local): CollectionGetReturn {
    switch (backgrounds.type) {
        case 'files':
        case 'urls':
        case 'color': {
            throw new Error('Can only fetch with "images" or "videos" type')
        }

        default:
    }

    // Check collection storage

    const collectionName = findCollectionName(backgrounds, local)
    const collection = local.backgroundCollections?.[collectionName] ?? []

    // Check collection format

    const images = (): BackgroundImage[] => {
        if (areOnlyImages(collection)) {
            return collection
        }
        throw new Error('Wrong background format')
    }

    const videos = (): BackgroundVideo[] => {
        if (areOnlyVideos(collection)) {
            return collection
        }
        throw new Error('Wrong background format')
    }

    return { images, videos }
}

function setCollection(backgrounds: Backgrounds, local: Local): CollectionSetReturn {
    switch (backgrounds.type) {
        case 'files':
        case 'urls':
        case 'color': {
            throw new Error('Cannot update with this type')
        }

        default:
    }

    function fromApi(json: Record<string, Background[]>): Local {
        for (const [key, list] of Object.entries(json)) {
            local.backgroundCollections[key] = list
        }

        return local
    }

    function fromList(list: Background[]): Local {
        const collectionName = findCollectionName(backgrounds, local)
        local.backgroundCollections[collectionName] = list

        return local
    }

    return { fromList, fromApi }
}

// 	Apply to DOM

export function applyBackground(media?: string | Background, res?: BackgroundSize, fast?: 'fast', _force?: true): void {
    const mediaWrapper = document.getElementById('background-media') as HTMLDivElement
    let resolution = res ? res : detectBackgroundSize()
    let item: HTMLElement

    if (typeof media === 'string') {
        mediaWrapper?.childNodes.forEach((node) => node.remove())
        document.documentElement.style.setProperty('--solid-background', media)
        document.dispatchEvent(new CustomEvent('addon-background-applied', { detail: { color: media } }))
        return
    }

    if (fast) {
        document.body.classList.add('init')
    }

    if (!media) {
        return
    }

    if (media.format === 'image') {
        // disables blur compression for animated gifs (flawed since some gifs aren't animated)
        resolution = media.mimetype === 'image/gif' ? 'full' : resolution
        const src = media.urls[resolution]
        item = createImageItem(src, media)
    } else {
        const fade = 4000 //ms
        const src = media.urls[resolution]
        item = createVideoItem(src, media, fade)
    }

    const wrapper = document.getElementById('background-wrapper')
    if (wrapper?.getAttribute('data-type') === 'color') {
        wrapper.setAttribute('data-type', media.format === 'video' ? 'videos' : 'images')
    }
    item.dataset.res = resolution
    mediaWrapper.prepend(item)

    if (mediaWrapper?.childElementCount > 1) {
        const children = Object.values(mediaWrapper?.children)
        const notHiding = children.filter((child) => !child.className.includes('hiding'))
        const lastVisible = notHiding.at(-1)

        if (fast) {
            document.body.classList.remove('init')
            setTimeout(() => mediaWrapper?.lastElementChild?.remove(), 200)
        } else {
            lastVisible?.classList.add('hiding')
            setTimeout(() => mediaWrapper?.lastElementChild?.remove(), 1200)
        }
    }
}

function createImageItem(src: string, media: BackgroundImage, callback?: () => void): HTMLDivElement {
    const backgroundsWrapper = document.getElementById('background-wrapper')
    const div = document.createElement('div')
    const img = new Image()

    img.addEventListener('load', () => {
        const isSmall = img.width <= 256 && img.height <= 256
        const isPng = !!media.mimetype?.includes('png')

        div?.classList.toggle('pixelated', isPng && isSmall)
        backgroundsWrapper?.classList.remove('hidden')
        applyThemeColor(media, img)
        updateCredits(media)

        if (callback) {
            callback()
        }
    })

    img.addEventListener('error', () => {
        if (src.startsWith('https://picsum.photos/')) {
            const fallback = getBuiltinDaylightList(daylightPeriod())[0]
            if (fallback?.urls?.full) {
                div.style.backgroundImage = `url(${fallback.urls.full})`
                applyThemeColor(fallback, img)
                updateCredits(fallback)
                return
            }
        }
        document.dispatchEvent(new CustomEvent('addon-background-applied', { detail: { clear: true } }))
    })

    img.src = src
    img.remove()

    div.classList.add('background-image')
    div.style.backgroundImage = `url(${src})`

    if (media?.file?.position) {
        const { size, x, y } = media.file.position

        div.style.backgroundSize = size
        div.style.backgroundPositionX = x
        div.style.backgroundPositionY = y
    }

    return div
}

function createVideoItem(src: string, media: BackgroundVideo, duration: number): HTMLElement {
    const backgroundsWrapper = document.getElementById('background-wrapper')
    const looper = setCurrentVideo(src, duration, 1)
    const container = looper.getContainer()

    looper.loop()

    if (media?.file?.video) {
        const { playbackRate, zoom, fade } = media.file.video

        container.style.transform = `scale(${zoom})`
        looper.setPlaybackRate(playbackRate)
        looper.setFadeTime(fade)
    }

    backgroundsWrapper?.classList.remove('hidden')

    return container
}

function preloadNextDaylightPeriod(backgrounds: Backgrounds, local: Local): void {
    const collectionName = backgrounds.images
    const isDaylight = backgrounds.type === 'images' && collectionName.includes('daylight')

    if (!isDaylight || backgrounds.frequency === 'pause') {
        return
    }

    const periods = ['night', 'noon', 'day', 'evening']
    const current = daylightPeriod(userDate().getTime())
    const next = periods[(periods.indexOf(current) + 1) % periods.length]
    const list = local.backgroundCollections?.[`${collectionName}-${next}`] ?? []

    for (const media of list.slice(0, 2)) {
        if (media.format === 'image') {
            const img = new Image()
            img.fetchPriority = 'low'
            img.src = media.urls[detectBackgroundSize()]
        }
    }
}

function publishUpcomingBackgrounds(items: Background[], res?: BackgroundSize): void {
    const activeRes = detectBackgroundSize()
    const resolution = res ?? activeRes
    if (res && res !== activeRes) {
        return
    }
    const urls: string[] = []
    for (const item of items) {
        if (item?.format !== 'image') {
            continue
        }
        const src = item.urls?.[resolution]
        if (src && !urls.includes(src)) {
            urls.push(src)
        }
        if (urls.length >= 3) {
            break
        }
    }
    if (urls.length === 0) {
        return
    }
    document.documentElement.dataset.addonNextBgs = JSON.stringify(urls)
    document.documentElement.dataset.addonNextBg = urls[0]
    document.dispatchEvent(new CustomEvent('addon-background-preload', { detail: { url: urls[0], urls } }))
}

function preloadBackground(media: Background | undefined, res?: BackgroundSize): void | Promise<unknown> {
    if (!media) {
        return
    }

    localStorage.setItem('backgroundPreloading', 'true')

    const resolution = res ? res : detectBackgroundSize()
    const src = media.urls[resolution]

    if (media.format === 'image') {
        publishUpcomingBackgrounds([media], resolution)
        const img = document.createElement('img')
        img.fetchPriority = 'low'

        return new Promise((resolve) => {
            img.addEventListener('load', () => {
                localStorage.removeItem('backgroundPreloading')
                img.remove()
                resolve(true)
            })
            img.addEventListener('error', () => {
                localStorage.removeItem('backgroundPreloading')
                img.remove()
                resolve(false)
            })

            img.src = src
        })
    }

    if (media.format === 'video') {
        const video = document.createElement('video')

        return new Promise((resolve) => {
            video.addEventListener('canplaythrough', () => {
                localStorage.removeItem('backgroundPreloading')
                video.remove()
                resolve(true)
            })

            // Wait the for applied video to continue buffering
            setTimeout(() => video.src = src, 600)
        })
    }
}

export function removeBackgrounds(): void {
    const mediaWrapper = document.getElementById('background-media') as HTMLDivElement | null
    if (!mediaWrapper) {
        return
    }
    // Snapshot only the existing nodes so a newly uploaded/applied background is never deleted
    const existing = Array.from(mediaWrapper.children)
    if (existing.length === 0) {
        return
    }
    setTimeout(() => {
        for (const node of existing) {
            node.classList.add('hiding')
        }
    })
    setTimeout(() => {
        for (const node of existing) {
            node.remove()
        }
    }, 2000)
}

function applyFilters({ blur, bright, fadein }: Partial<Backgrounds>): void {
    if (blur !== undefined) {
        document.documentElement.style.setProperty('--blur', `${blur}px`)
        document.body.classList.toggle('blurred', blur >= 15)
    }

    if (bright !== undefined) {
        document.documentElement.style.setProperty('--brightness', `${bright}`)
    }

    if (fadein !== undefined) {
        document.documentElement.style.setProperty('--fade-in', `${fadein}ms`)
    }
}

function applyTexture(texture: Backgrounds['texture'] = { type: 'none' }): void {
    const wrapper = document.getElementById('background-wrapper')
    const domtexture = document.getElementById('background-texture')

    if (!(domtexture && wrapper)) {
        return
    }

    const safeTexture = texture ?? { type: 'none' }
    const textureType = safeTexture.type in TEXTURE_RANGES ? safeTexture.type : 'none'
    const ranges = TEXTURE_RANGES[textureType]
    const color = safeTexture.color ?? ranges.color
    const size = safeTexture.size ?? ranges.size.value
    const opacity = safeTexture.opacity ?? ranges.opacity.value

    wrapper.dataset.texture = textureType
    document.documentElement.style.setProperty('--texture-color', `${color}`)
    document.documentElement.style.setProperty('--texture-color-transparent', `${color}77`)
    document.documentElement.style.setProperty('--texture-opacity', `${opacity}`)
    document.documentElement.style.setProperty('--texture-size', `${size}px`)
}

// 	Settings options

export function initBackgroundOptions(sync: Sync, local: Local): void {
    initFilesSettingsOptions(local)
    initUrlsEditor(sync.backgrounds, local)
    createProviderSelect(sync.backgrounds)
    handleBackgroundOptions(sync.backgrounds)
}

function handleBackgroundOptions(backgrounds: Backgrounds): void {
    const type = backgrounds.type
    const withVideos = type === 'videos' || type === 'files' || type === 'urls'
    const withCredits = type === 'images' || type === 'videos'

    document.getElementById('local_options')?.classList.toggle('shown', type === 'files')
    document.getElementById('solid_options')?.classList.toggle('shown', type === 'color')
    document.getElementById('unsplash_options')?.classList.toggle('shown', type === 'images')
    document.getElementById('background-urls-option')?.classList.toggle('shown', type === 'urls')
    document.getElementById('background-freq-option')?.classList.toggle('shown', type !== 'color')
    document.getElementById('background-filters-options')?.classList.toggle('shown', type !== 'color')
    document.getElementById('background-fadein-option')?.classList.toggle('shown', type !== 'color')
    document.getElementById('background-video-sound-options')?.classList.toggle('shown', withVideos)
    document.getElementById('background-credits-option')?.classList.toggle('shown', withCredits)

    handleTextureOptions(backgrounds)
    handleProviderOptions(backgrounds)
    handleBackgroundActions(backgrounds)
}

function handleTextureOptions(backgrounds: Backgrounds): void {
    const texture = backgrounds.texture ?? { type: 'none' }
    const textureType = texture.type in TEXTURE_RANGES ? texture.type : 'none'
    const hasTexture = textureType !== 'none'

    document.getElementById('background-texture-options')?.classList.toggle('shown', hasTexture)

    if (hasTexture) {
        const iOpacity = document.querySelector<HTMLInputElement>('#i_texture-opacity')
        const iSize = document.querySelector<HTMLInputElement>('#i_texture-size')
        const colorOption = document.querySelector<HTMLElement>('#background-texture-color-option')

        const ranges = TEXTURE_RANGES[textureType]
        const { opacity, size } = texture

        // shows and hides texture color option
        colorOption?.classList.toggle('shown', ranges.color !== undefined)

        if (iOpacity) {
            iOpacity.min = ranges.opacity.min
            iOpacity.max = ranges.opacity.max
            iOpacity.step = ranges.opacity.step
            iOpacity.value = opacity === undefined ? ranges.opacity.value : opacity.toString()
            webkitRangeTrackColor(iOpacity)
        }

        if (iSize) {
            iSize.min = ranges.size.min
            iSize.max = ranges.size.max
            iSize.step = ranges.size.step
            iSize.value = size === undefined ? ranges.size.value : size.toString()
            webkitRangeTrackColor(iSize)
        }
    }
}

function handleProviderOptions(backgrounds: Backgrounds): void {
    switch (backgrounds.type) {
        case 'files':
        case 'urls':
        case 'color': {
            document.getElementById('background-provider-option')?.classList.remove('shown')
            return
        }

        default:
    }

    document.getElementById('background-provider-option')?.classList.add('shown')

    const collectionName = backgrounds[backgrounds.type]
    const hasCollections = collectionName.includes('coll')
    const hasSearch = collectionName.includes('search')

    const domusercoll = document.querySelector<HTMLInputElement>('#i_background-user-coll')
    const domusersearch = document.querySelector<HTMLInputElement>('#i_background-user-search')
    const domusercolloption = document.querySelector<HTMLElement>('#background-user-coll-option')
    const domusersearchoption = document.querySelector<HTMLElement>('#background-user-search-option')
    const optionsExist = domusercoll && domusersearch && domusercolloption && domusersearchoption

    if (optionsExist) {
        domusercolloption.classList.toggle('shown', hasCollections)
        domusersearchoption.classList.toggle('shown', hasSearch)
        domusercoll.value = backgrounds.queries[collectionName] ?? ''
        domusersearch.value = backgrounds.queries[collectionName] ?? ''
    }
}

function createProviderSelect(backgrounds: Backgrounds): void {
    const backgroundProvider = document.querySelector<HTMLSelectElement>('#i_background-provider')
    const providersType = backgrounds.type === 'images' ? 'IMAGES' : 'VIDEOS'
    const providersList = PROVIDERS[providersType]

    if (!backgroundProvider) {
        throw new Error('Cannot find #i_background-provider')
    }

    for (const node of Object.values(backgroundProvider.children)) {
        node.remove()
    }

    for (const provider of providersList) {
        const optgroup = document.createElement('optgroup')
        optgroup.label = provider.optgroup
        backgroundProvider?.appendChild(optgroup)

        for (const option of provider.options) {
            const opt = document.createElement('option')
            opt.textContent = option.name
            opt.value = option.value
            optgroup.appendChild(opt)
        }
    }

    switch (backgrounds.type) {
        case 'images':
        case 'videos': {
            const collectionName = backgrounds[backgrounds.type]
            backgroundProvider.value = collectionName
            break
        }

        default:
    }
}

async function blurResolutionControl(sync: Sync, local: Local): Promise<void> {
    if (sync.backgrounds.type === 'files') {
        const ids = lastUsedBackgroundFiles(local.backgroundFiles)
        const image = await mediaFromFiles(ids[0], local)
        applyBackground(image, 'full')
        return
    }

    const [current, next] = await getCurrentBackgrounds(sync, local)

    preloadBackground(current, 'small')

    preloadBackground(current, 'full')?.then(() => {
        applyBackground(current, 'full', 'fast')
        preloadBackground(next, 'full')
    })
}

//  Helpers

async function getCurrentBackgrounds(sync: Sync, local: Local): Promise<[Background, Background] | []> {
    if (sync.backgrounds.type === 'files') {
        const ids = lastUsedBackgroundFiles(local.backgroundFiles)
        const current = await mediaFromFiles(ids[0], local)
        const next = await mediaFromFiles(ids[1], local)
        return [current, next]
    }
    if (sync.backgrounds.frequency === 'pause' && sync.backgrounds.pausedImage) {
        const lists = getCollection(sync.backgrounds, local)
        const images = lists.images()
        return [sync.backgrounds.pausedImage, images[0]]
    }
    if (sync.backgrounds.frequency === 'pause' && sync.backgrounds.pausedVideo) {
        const lists = getCollection(sync.backgrounds, local)
        const videos = lists.videos()
        return [sync.backgrounds.pausedVideo, videos[0]]
    }
    if (sync.backgrounds.type === 'images') {
        const lists = getCollection(sync.backgrounds, local)
        const images = lists.images()
        return [images[0], images[1]]
    }
    if (sync.backgrounds.type === 'videos') {
        const lists = getCollection(sync.backgrounds, local)
        const videos = lists.videos()
        return [videos[0], videos[1]]
    }

    return []
}

function detectBackgroundSize(): 'full' | 'small' {
    return document.body.className.includes('blurred') ? 'small' : 'full'
}

function applyThemeColor(image: BackgroundImage, img: HTMLImageElement): void {
    let color = image.color

    if (!color) {
        color = getAverageColor(img)
    }

    document.dispatchEvent(new CustomEvent('addon-background-applied', { detail: { img, color } }))

    if (color) {
        const fadein = Number.parseInt(document.documentElement.style.getPropertyValue('--fade-in'))
        document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)

        setTimeout(() => {
            document.documentElement.style.setProperty('--average-color', color)
        }, fadein)
    }
}

function pauseVideoOnVisibilityChange(): void {
    document.querySelectorAll('video')?.forEach((video) => {
        if (document.hidden) {
            video.pause()
        } else {
            video.play().catch(() => {})
        }
    })
}

function getAverageColor(img: HTMLImageElement): undefined | string {
    try {
        // Create a canvas element
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')

        // resizing the image for better performance
        const maxDimension = 100

        // Calculate the scaling factor to maintain aspect ratio
        const scale = Math.min(maxDimension / img.width, maxDimension / img.height)

        // Set canvas dimensions to the scaled image dimensions
        canvas.width = img.width * scale
        canvas.height = img.height * scale

        // Draw the image onto the canvas
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height)

        // Get the image data from the canvas
        const imageData = ctx?.getImageData(0, 0, canvas.width, canvas.height)
        const data = imageData?.data

        let r = 0
        let g = 0
        let b = 0
        let count = 0

        // Loop through the image data and sum the color values
        if (data) {
            for (let i = 0; i < data.length; i += 4) {
                r += data[i]
                g += data[i + 1]
                b += data[i + 2]
                count++
            }
        }

        // Calculate the average color
        r = Math.floor(r / count)
        g = Math.floor(g / count)
        b = Math.floor(b / count)

        // Output the average color in RGB format
        return rgbToHex(r, g, b)
    } catch (_error) {
        //...
    }
}

export async function syncBackgroundOnlineMode(enabled: boolean): Promise<void> {
    const sync = await storage.sync.get('backgrounds')
    const local = await storage.local.get()
    if (sync.backgrounds.type !== 'images') {
        return
    }
    const collectionName = findCollectionName(sync.backgrounds, local)
    const nextList = enabled && navigator.onLine ? getCuratedPicsumList(true) : getBuiltinDaylightList(daylightPeriod())
    local.backgroundCollections ??= {}
    local.backgroundCollections[collectionName] = nextList
    local.backgroundLastChange = userDate().toString()
    if (!enabled && sync.backgrounds.pausedImage?.urls?.full?.startsWith('https://picsum.photos/')) {
        sync.backgrounds.pausedImage = nextList[0]
        await storage.sync.set({ backgrounds: sync.backgrounds })
    }
    await storage.local.set({
        backgroundCollections: local.backgroundCollections,
        backgroundLastChange: local.backgroundLastChange,
    })
    applyBackground(nextList[0])
    if (nextList[1]) {
        publishUpcomingBackgrounds(nextList.slice(1, 4))
    }
}

export function toggleMuteStatus(muted = true): void {
    document.querySelectorAll<HTMLVideoElement>('#background-media video').forEach((video) => {
        video.dispatchEvent(
            new CustomEvent('muteStatusChange', {
                detail: {
                    status: muted,
                },
            }),
        )
    })
}

function isBackgroundType(str = ''): str is Sync['backgrounds']['type'] {
    return ['files', 'urls', 'images', 'videos', 'color'].includes(str)
}
function isBackgroundTexture(str = ''): str is Sync['backgrounds']['texture']['type'] {
    return [
        'none',
        'grain',
        'verticalDots',
        'diagonalDots',
        'topographic',
        'checkerboard',
        'isometric',
        'grid',
        'verticalLines',
        'horizontalLines',
        'diagonalStripes',
        'verticalStripes',
        'horizontalStripes',
        'diagonalLines',
        'aztec',
        'circuitBoard',
        'ticTacToe',
        'endlessClouds',
        'vectorGrain',
        'waves',
        'honeycomb',
    ].includes(str)
}
function isFrequency(str = ''): str is Frequency {
    return ['tabs', 'hour', 'day', 'period', 'pause'].includes(str)
}

function _isVideo(item: BackgroundVideo | BackgroundImage): item is BackgroundVideo {
    return item.format === 'video'
}
function _isImage(item: BackgroundVideo | BackgroundImage): item is BackgroundImage {
    return item.format === 'image'
}
function areOnlyImages(list: Background[]): list is BackgroundImage[] {
    return list?.every((item) => item.format === 'image')
}
function areOnlyVideos(list: Background[]): list is BackgroundVideo[] {
    return list?.every((item) => item.format === 'video')
}
