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
import { CURATED_DAYLIGHT_WALLPAPERS, getCuratedDaylightList } from '../../src/scripts/features/backgrounds/curated.ts'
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

Deno.test('Batch 2/W3: curated 4-period wallpaper pool has 40-60 verified entries with attribution', async () => {
    assertEquals(CURATED_DAYLIGHT_WALLPAPERS.length >= 40 && CURATED_DAYLIGHT_WALLPAPERS.length <= 60, true)
    const ids = new Set(CURATED_DAYLIGHT_WALLPAPERS.map((w) => w.id))
    assertEquals(ids.size, CURATED_DAYLIGHT_WALLPAPERS.length)

    for (const period of ['morning', 'noon', 'evening', 'night'] as const) {
        const list = getCuratedDaylightList(period, false)
        assertEquals(list.length >= 8, true, `expected >=8 wallpapers for ${period}, got ${list.length}`)
        for (const item of list) {
            assertEquals(item.urls.full.startsWith('https://upload.wikimedia.org/'), true)
            assertEquals(item.urls.small.startsWith('https://upload.wikimedia.org/'), true)
            assertEquals(Boolean(item.username?.trim()), true)
            assertEquals(Boolean(item.page?.startsWith('https://commons.wikimedia.org/wiki/')), true)
        }
    }

    // Offline bundled 4 wallpapers must stay strictly under 1 MB combined
    let totalBytes = 0
    for (const slot of ['morning', 'noon', 'evening', 'night'] as const) {
        const info = await Deno.stat(`src/assets/wallpapers/daylight-${slot}.jpg`)
        assertEquals(info.isFile, true)
        assertEquals(info.size > 10_000, true)
        totalBytes += info.size
    }
    assertEquals(totalBytes < 1_048_576, true, `offline wallpapers total ${totalBytes} bytes >= 1 MB`)
})

Deno.test('Batch 3: updateCredits clears stale photographer credit when reverting to local Daylight', () => {
    document.body.innerHTML = `
        <div id="credit-container"><div id="credit"></div></div>
        <a id="download-background"></a>
    `
    const online = getCuratedDaylightList('noon', false)[0]
    updateCredits(online)
    const creditEl = document.getElementById('credit')!
    const dlEl = document.getElementById('download-background')!
    assertEquals((creditEl.textContent?.length ?? 0) > 0, true)
    assertEquals(dlEl.dataset.downloadUrl, online.download)

    updateCredits(BUILTIN_DAYLIGHT_IMAGES.noon)
    assertEquals(creditEl.textContent, '')
    assertEquals(dlEl.dataset.downloadUrl, undefined)
})
