import { assertEquals } from '@std/assert'
import '../init.ts'

import {
    getExportableAddonConfig,
    importAddonConfig,
    isOnlineEnhanceEnabled,
    readAddonConfig,
    resetAddonConfig,
    setOnlineEnhanceEnabled,
} from '../../src/scripts/addons/addon-store.ts'
import { stripLocalOnlySyncKeys } from '../../src/scripts/storage.ts'
import { CURATED_PICSUM_WALLPAPERS, getCuratedPicsumList } from '../../src/scripts/features/backgrounds/picsum.ts'
import { updateCredits } from '../../src/scripts/features/backgrounds/credits.ts'
import { BUILTIN_DAYLIGHT_IMAGES } from '../../src/scripts/features/backgrounds/builtin.ts'

Deno.test('Batch 2: onlineEnhance defaults false, round-trips via addon config, never enters sync', () => {
    resetAddonConfig()
    assertEquals(isOnlineEnhanceEnabled(), false)
    assertEquals(readAddonConfig().onlineEnhance.enabled, false)

    setOnlineEnhanceEnabled(true)
    assertEquals(isOnlineEnhanceEnabled(), true)

    const exported = structuredClone(getExportableAddonConfig())
    assertEquals(exported.onlineEnhance.enabled, true)

    resetAddonConfig()
    assertEquals(isOnlineEnhanceEnabled(), false)

    importAddonConfig(exported)
    assertEquals(isOnlineEnhanceEnabled(), true)

    const stripped = stripLocalOnlySyncKeys({ lang: 'zh-CN', lumentabAddons: exported })
    assertEquals('lumentabAddons' in stripped, false)

    resetAddonConfig()
})

Deno.test('Batch 2: curated Picsum wallpaper list has >=60 unique verified entries', () => {
    assertEquals(CURATED_PICSUM_WALLPAPERS.length >= 60, true)
    const ids = new Set(CURATED_PICSUM_WALLPAPERS.map((w) => w.id))
    assertEquals(ids.size, CURATED_PICSUM_WALLPAPERS.length)

    for (const item of CURATED_PICSUM_WALLPAPERS) {
        assertEquals(Number.isInteger(item.id) && item.id >= 0, true)
        assertEquals(item.author.trim().length > 0, true)
        assertEquals(item.page.startsWith('https://'), true)
    }

    const list = getCuratedPicsumList(false)
    assertEquals(list.length, CURATED_PICSUM_WALLPAPERS.length)
    assertEquals(list[0].urls.full, `https://picsum.photos/id/${CURATED_PICSUM_WALLPAPERS[0].id}/1920/1080`)
    assertEquals(list[0].urls.small, `https://picsum.photos/id/${CURATED_PICSUM_WALLPAPERS[0].id}/640/360`)
})

Deno.test('Batch 3: updateCredits clears stale photographer credit when reverting to local Daylight', () => {
    document.body.innerHTML = `
        <div id="credit-container"><div id="credit"></div></div>
        <a id="download-background"></a>
    `
    const picsum = getCuratedPicsumList(false)[0]
    updateCredits(picsum)
    const creditEl = document.getElementById('credit')!
    const dlEl = document.getElementById('download-background')!
    assertEquals(creditEl.textContent?.includes(picsum.username!), true)
    assertEquals(dlEl.dataset.downloadUrl, picsum.download)

    updateCredits(BUILTIN_DAYLIGHT_IMAGES.noon)
    assertEquals(creditEl.textContent, '')
    assertEquals(dlEl.dataset.downloadUrl, undefined)
})
