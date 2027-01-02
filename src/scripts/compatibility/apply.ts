import { removeLinkgroupDuplicates, removeWorldClocksDuplicate, toggleMoveWidgets } from './filters.ts'
import { CURRENT_VERSION, PLATFORM, SYNC_DEFAULT } from '../defaults.ts'
import { filterByVersion } from './versions.ts'
import { deepmergeAll } from '@victr/deepmerge'
import { toSemVer } from '../utils/semver.ts'
import type { Sync } from '../../types/sync.ts'

/**
 * 1. Add condition for the latest version in versions.ts
 * 2. Create needed filters for this version in filters.ts
 * 3. Export these filters in your condition
 */

const LEGACY_BONJOURR_KEYS = [
    'background_type',
    'background_blur',
    'background_bright',
    'links',
    'linktabs',
    'dynamic',
    'unsplash',
    'usdate',
    'searchbar_engine',
    'searchbar_newtab',
] as const

export function isLumenTabExportData(data: Partial<Sync>): boolean {
    const version = data?.about?.version
    if (typeof version !== 'string') {
        return false
    }
    const ver = toSemVer(version)
    if (ver.major < 1 || ver.major >= 10) {
        return false
    }
    return !LEGACY_BONJOURR_KEYS.some((key) => key in data)
}

export function filterData(from: 'update', current: Sync): Sync
export function filterData(from: 'import', current: Sync, target: Partial<Sync>): Sync
export function filterData(from: 'update' | 'import', current: Sync, target?: Partial<Sync>): Sync {
    let newcurrent = current
    let newtarget = target ?? {}

    if (from === 'update') {
        const user = isLumenTabExportData(newcurrent) ? toSemVer(CURRENT_VERSION) : toSemVer(newcurrent.about.version)
        newcurrent = filterByVersion(newcurrent, user) as Sync
    }

    if (from === 'import') {
        // Prepare imported data compatibility
        const isLumenTabBackup = isLumenTabExportData(newtarget)
        const isFullBackup = isLumenTabBackup ||
            ('about' in newtarget && ('linkgroups' in newtarget || 'backgrounds' in newtarget))
        const importVersion = isLumenTabBackup ? toSemVer(CURRENT_VERSION) : toSemVer(undefined)
        newtarget = filterByVersion(newtarget, importVersion)

        if (isFullBackup) {
            const base = structuredClone(SYNC_DEFAULT)
            newcurrent = deepmergeAll(base, newtarget) as Sync
            newcurrent = removeWorldClocksDuplicate(newcurrent, newtarget)
            newcurrent = toggleMoveWidgets(newcurrent, newtarget)
        } else {
            // Detect if merging between settings is needed
            const currentKeyAmount = Object.keys(newcurrent).length
            const targetKeyAmount = Object.keys(newtarget).length
            const needMerging = targetKeyAmount !== currentKeyAmount

            if (needMerging) {
                newcurrent = deepmergeAll(newcurrent, newtarget) as Sync

                // After merge only
                newcurrent = removeWorldClocksDuplicate(newcurrent, newtarget)
                newcurrent = toggleMoveWidgets(newcurrent, newtarget)
            } else {
                newcurrent = newtarget as Sync
            }
        }

        if (newcurrent.linkgroups) {
            newcurrent = removeLinkgroupDuplicates(newcurrent)
        }
    }

    //

    if (newcurrent.searchbar) {
        newcurrent.searchbar.on = false
    }

    // Retire frosted square icon rim and dead upstream UI modes on migrated/imported configs
    newcurrent.linkbackgrounds = false
    if (newcurrent.backgrounds?.type === 'videos') {
        newcurrent.backgrounds.type = 'images'
    }
    if (newcurrent.weather?.geolocation === 'approximate') {
        newcurrent.weather.geolocation = 'off'
    }

    newcurrent.about = {
        browser: PLATFORM,
        version: CURRENT_VERSION,
    }

    delete newcurrent.syncbookmarks
    delete newcurrent.settingssync
    delete newcurrent.custom_every
    delete newcurrent.custom_time
    delete newcurrent.searchbar_newtab
    delete newcurrent.searchbar_newtab
    delete newcurrent.searchbar_engine
    delete newcurrent.cssHeight
    delete newcurrent.linktabs
    delete newcurrent.links
    delete newcurrent.dynamic
    delete newcurrent.unsplash
    delete newcurrent.background_blur
    delete newcurrent.background_bright
    delete newcurrent.background_type
    delete newcurrent.usdate
    //@ts-ignore -> Property '...' does not exist on type '...'
    delete newcurrent?.weather?.location
    //@ts-ignore -> Property '...' does not exist on type '...'
    delete newcurrent?.weather?.lastState
    //@ts-ignore -> Property '...' does not exist on type '...'
    delete newcurrent?.weather?.lastCall
    delete newcurrent.lumentabAddons

    return newcurrent
}
