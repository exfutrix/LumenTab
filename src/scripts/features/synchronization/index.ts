import { findGistId, isGistTokenValid, retrieveGist, sendGist, setGistStatus } from './gist.ts'
import { buildBackgroundUrls, parseUrlList } from '../backgrounds/urls.ts'
import { filterData } from '../../compatibility/apply.ts'
import { isDistantUrlValid, receiveFromURL } from './url.ts'
import { onSettingsLoad } from '../../utils/onsettingsload.ts'
import { networkForm } from '../../shared/form.ts'
import { fadeOut } from '../../shared/dom.ts'
import { storage } from '../../storage.ts'
import { hasDataCollectionPermission, requestDataCollectionPermission } from '../../utils/permissions.ts'
import { showAddonToast } from '../../addons/addon-toast.ts'
import { addonText } from '../../addons/addon-i18n.ts'
import { importAddonConfig } from '../../addons/addon-store.ts'

import type { Local, SyncType } from '../../../types/local.ts'

interface SyncUpdate {
    type?: string
    freq?: string
    url?: string
    status?: string
    gistToken?: string
    firefoxPersist?: boolean
    down?: true
    up?: true
}

const gistsyncform = networkForm('f_gistsync')
const urlsyncform = networkForm('f_urlsync')

export function synchronization(init?: Local, update?: SyncUpdate): void {
    if (init) {
        onSettingsLoad(() => {
            toggleSyncSettingsOption(init)
        })
    }

    if (update) {
        updateSyncOption(update)
    }
}

async function updateSyncOption(update: SyncUpdate): Promise<void> {
    const local = await storage.local.get(['gistId', 'gistToken', 'distantUrl', 'syncType'])
    const data = await storage.sync.get()

    if (update.down) {
        if (local.syncType === 'gist') {
            if (!(await requestDataCollectionPermission('authenticationInfo'))) {
                gistsyncform.warn('Permission denied')
                showAddonToast(
                    addonText(
                        '未授权凭据传输，已取消 GitHub Gist 同步',
                        'Authentication data permission denied — GitHub Gist sync cancelled',
                    ),
                )
                return
            }
            gistsyncform.load()

            try {
                const id = local.gistId ?? ''
                const token = local.gistToken ?? ''
                const incoming = { ...await retrieveGist(token, id) }
                if ('lumentabAddons' in incoming) {
                    importAddonConfig(incoming.lumentabAddons)
                    delete incoming.lumentabAddons
                }
                const merged = filterData('import', data, incoming)
                await storage.sync.clear()
                await storage.sync.set(merged)
                if (merged.backgrounds?.type === 'urls') {
                    const urls = parseUrlList(merged.backgrounds.urls ?? '')
                    if (urls.length > 0) {
                        storage.local.set({ backgroundUrls: buildBackgroundUrls(urls) })
                    }
                }
                fadeOut()
            } catch (err) {
                gistsyncform.warn(err as string)
            }
        }

        if (local.syncType === 'url') {
            urlsyncform.load()

            try {
                const incoming = { ...await receiveFromURL(local.distantUrl) }
                if ('lumentabAddons' in incoming) {
                    importAddonConfig(incoming.lumentabAddons)
                    delete incoming.lumentabAddons
                }
                const merged = filterData('import', data, incoming)
                await storage.sync.clear()
                await storage.sync.set(merged)
                if (merged.backgrounds?.type === 'urls') {
                    const urls = parseUrlList(merged.backgrounds.urls ?? '')
                    if (urls.length > 0) {
                        storage.local.set({ backgroundUrls: buildBackgroundUrls(urls) })
                    }
                }
                fadeOut()
            } catch (err) {
                urlsyncform.warn(err as string)
            }
        }
    }

    if (update.up) {
        if (local.syncType === 'gist') {
            if (!(await requestDataCollectionPermission('authenticationInfo'))) {
                gistsyncform.warn('Permission denied')
                showAddonToast(
                    addonText(
                        '未授权凭据传输，已取消 GitHub Gist 同步',
                        'Authentication data permission denied — GitHub Gist sync cancelled',
                    ),
                )
                return
            }
            gistsyncform.load()

            try {
                const token = local.gistToken ?? ''
                const id = await sendGist(token, local.gistId, data)

                gistsyncform.accept()

                local.gistId = id
                storage.local.set({ gistId: id })
                toggleSyncSettingsOption(local)
            } catch (error) {
                gistsyncform.warn(error as string)
            }
        }
    }

    if (update.gistToken === '') {
        local.gistToken = ''
        local.gistId = ''
        storage.local.remove('gistToken')
        storage.local.remove('gistId')
        gistsyncform.accept()
        toggleSyncSettingsOption(local)
        return
    }

    if (update.url === '') {
        local.distantUrl = ''
        storage.local.remove('distantUrl')
        toggleSyncSettingsOption(local)
        return
    }

    if (update.gistToken) {
        if (!(await requestDataCollectionPermission('authenticationInfo'))) {
            gistsyncform.warn('Permission denied')
            showAddonToast(
                addonText(
                    '未授权凭据传输，已取消 GitHub Gist 同步',
                    'Authentication data permission denied — GitHub Gist sync cancelled',
                ),
            )
            return
        }
        gistsyncform.load()

        try {
            local.gistToken = update.gistToken
            local.gistId = await findGistId(local.gistToken)

            storage.local.set({ gistId: local.gistId })
            storage.local.set({ gistToken: local.gistToken })

            gistsyncform.accept()
            toggleSyncSettingsOption(local)
        } catch (error) {
            gistsyncform.warn(error as string)
        }
    }

    if (update.url) {
        urlsyncform.load()

        try {
            await receiveFromURL(update.url)
            urlsyncform.accept('i_urlsync', update.url)

            local.distantUrl = update.url
            storage.local.set({ distantUrl: update.url })
            toggleSyncSettingsOption(local)
        } catch (error) {
            urlsyncform.warn(error as string)
        }
    }

    if (isSyncType(update.type)) {
        local.syncType = update.type
        storage.local.set({ syncType: local.syncType })
        storage.type.change(update.type === 'browser' ? 'sync' : 'local', data)

        toggleSyncSettingsOption(local)
        handleStoragePersistence(update.type)
    }

    if (update.firefoxPersist) {
        localStorage.choseStoragePersistence = 'true'
        toggleSyncSettingsOption(local)
    }
}

async function handleStoragePersistence(type?: SyncType): Promise<boolean | undefined> {
    if (!navigator?.storage?.persisted) {
        return
    }

    const persisted = await navigator.storage.persisted()

    if (type !== 'off') {
        return
    }

    if (!persisted) {
        await navigator.storage.persist()
    }
}

async function toggleSyncSettingsOption(local?: Local): Promise<void> {
    const gistId = local?.gistId
    const gistToken = local?.gistToken
    const distantUrl = local?.distantUrl
    const type = local?.syncType

    const iGistsync = document.querySelector<HTMLInputElement>('#i_gistsync')
    const iUrlsync = document.querySelector<HTMLInputElement>('#i_urlsync')
    const bGistdown = document.querySelector<HTMLInputElement>('#b_gistdown')
    const bGistup = document.querySelector<HTMLInputElement>('#b_gistup')
    const bUrldown = document.querySelector<HTMLInputElement>('#b_urldown')

    bGistdown?.setAttribute('disabled', '')
    bUrldown?.setAttribute('disabled', '')
    bGistup?.setAttribute('disabled', '')

    if (iGistsync && gistToken) {
        iGistsync.value = gistToken
    }
    if (iUrlsync && distantUrl) {
        iUrlsync.value = distantUrl
    }

    const choseStoragePersistence = localStorage.choseStoragePersistence === 'true'
    document.getElementById('disabled-sync')?.classList.toggle('shown', !choseStoragePersistence)

    switch (type) {
        case 'off':
        case 'browser': {
            document.getElementById('url-sync')?.classList.remove('shown')
            document.getElementById('sync-freq')?.classList.remove('shown')
            document.getElementById('gist-sync')?.classList.remove('shown')
            break
        }

        case 'gist': {
            document.getElementById('gist-sync')?.classList.add('shown')
            document.getElementById('url-sync')?.classList.remove('shown')
            document.getElementById('disabled-sync')?.classList.remove('shown')

            const allowed = await hasDataCollectionPermission('authenticationInfo')
            if (allowed) {
                const isValid = await isGistTokenValid(gistToken)

                if (isValid) {
                    bGistdown?.removeAttribute('disabled')
                    bGistup?.removeAttribute('disabled')
                }

                setGistStatus(gistToken, gistId)
            }

            break
        }

        case 'url': {
            document.getElementById('url-sync')?.classList.add('shown')
            document.getElementById('gist-sync')?.classList.remove('shown')
            document.getElementById('disabled-sync')?.classList.remove('shown')

            if (await isDistantUrlValid(distantUrl)) {
                bUrldown?.removeAttribute('disabled')
            }

            break
        }

        default:
    }
}

// Type check

function isSyncType(val = ''): val is SyncType {
    return ['browser', 'gist', 'url', 'off'].includes(val)
}

// function isSyncFreq(val: string): val is SyncFreq {
// 	return ['newtabs', 'start', 'manual'].includes(val)
// }
