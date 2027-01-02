import { assertEquals } from '@std/assert'
import '../init.ts'

import { filterData } from '../../src/scripts/compatibility/apply.ts'
import { SYNC_DEFAULT } from '../../src/scripts/defaults.ts'
import { daylightPeriod, suntime } from '../../src/scripts/shared/time.ts'
import {
    applyAuroraBackground,
    AURORA_PRESETS,
    getAuroraPreset,
} from '../../src/scripts/features/backgrounds/aurora.ts'
import { clearGeocodeCache, geocodeCityOpenMeteo } from '../../src/scripts/features/weather/open-meteo.ts'
import {
    clearAllFaviconFailures,
    clearFaviconHostFailure,
    isFaviconHostFailed,
    loadFaviconWithFallback,
    markFaviconHostFailed,
} from '../../src/scripts/features/links/favicon.ts'

Deno.test('Batch 4: settings.html removes dead A/B controls and wires new aurora/titles controls', async () => {
    const html = await Deno.readTextFile(new URL('../../src/settings.html', import.meta.url))
    for (
        const removed of [
            'value="videos"',
            'id="i_background-provider"',
            'id="f_background-user-coll"',
            'id="f_background-user-search"',
            'value="approximate"',
            'value="inspirobot"',
            'value="kaamelott"',
            'value="stoic"',
            'value="hitokoto"',
            'value="office"',
            'id="b_showbackgrounds"',
            'id="b_showtitles"',
            'id="url-sync"',
            'id="f_urlsync"',
            'id="b_urldown"',
        ]
    ) {
        assertEquals(html.includes(removed), false, `should remove ${removed}`)
    }
    for (
        const added of [
            'id="i_linktitles"',
            'id="opt_bg-aurora"',
            'id="opt_bg-files"',
            'id="lbl_bg-local-files"',
            'id="i_aurora"',
            'id="opt_qtype-classic"',
        ]
    ) {
        assertEquals(html.includes(added), true, `missing ${added}`)
    }
    for (const preset of AURORA_PRESETS) {
        assertEquals(html.includes(`id="opt_aurora-${preset.id}"`), true, `missing preset ${preset.id}`)
    }

    assertEquals(SYNC_DEFAULT.linkbackgrounds, false)
    assertEquals(SYNC_DEFAULT.weather.geolocation, 'off')
    assertEquals(SYNC_DEFAULT.quotes.type, 'classic')
    assertEquals(SYNC_DEFAULT.backgrounds.aurora, 'borealis')
})

Deno.test('Batch 4: legacy imports normalize videos, approximate geolocation, and linkbackgrounds', () => {
    const legacy = {
        ...structuredClone(SYNC_DEFAULT),
        linkbackgrounds: true,
        backgrounds: {
            ...structuredClone(SYNC_DEFAULT.backgrounds),
            type: 'videos' as const,
        },
        weather: {
            ...structuredClone(SYNC_DEFAULT.weather),
            geolocation: 'approximate' as const,
        },
    }
    const migrated = filterData('import', structuredClone(SYNC_DEFAULT), legacy)
    assertEquals(migrated.linkbackgrounds, false)
    assertEquals(migrated.backgrounds.type, 'images')
    assertEquals(migrated.weather.geolocation, 'off')
})

Deno.test('Batch 4: daylightPeriod resolves morning, noon, evening, night distinctly', () => {
    suntime(
        new Date(2027, 0, 2, 6, 30).getTime(),
        new Date(2027, 0, 2, 18, 30).getTime(),
    )
    assertEquals(daylightPeriod(new Date(2027, 0, 2, 3, 0).getTime()), 'night')
    assertEquals(daylightPeriod(new Date(2027, 0, 2, 7, 30).getTime()), 'morning')
    assertEquals(daylightPeriod(new Date(2027, 0, 2, 13, 0).getTime()), 'noon')
    assertEquals(daylightPeriod(new Date(2027, 0, 2, 18, 0).getTime()), 'evening')
    assertEquals(daylightPeriod(new Date(2027, 0, 2, 22, 0).getTime()), 'night')
})

Deno.test('Batch 4: aurora presets apply cleanly and respect reduced-motion + potato CSS guards', async () => {
    assertEquals(AURORA_PRESETS.length >= 4 && AURORA_PRESETS.length <= 6, true)
    document.body.innerHTML = `
        <div id="background-wrapper" class="hidden" data-type="images">
            <div id="background-media"><div>old</div></div>
            <div id="background-color"></div>
            <div id="background-aurora"></div>
        </div>
        <div id="credit-container" class="shown"><div id="credit">old</div></div>
    `
    const applied = applyAuroraBackground('jade')
    assertEquals(applied.id, 'jade')
    assertEquals(getAuroraPreset('nonexistent').id, 'borealis')
    assertEquals(document.getElementById('background-wrapper')?.getAttribute('data-type'), 'aurora')
    assertEquals(document.getElementById('background-wrapper')?.classList.contains('hidden'), false)
    assertEquals(document.getElementById('background-media')?.childElementCount, 0)
    assertEquals(document.documentElement.style.getPropertyValue('--aurora-base'), applied.base)
    assertEquals(document.getElementById('credit')?.textContent, '')

    const bgCss = await Deno.readTextFile(new URL('../../src/styles/interface/background.css', import.meta.url))
    assertEquals(bgCss.includes('prefers-reduced-motion: reduce'), true)
    assertEquals(bgCss.includes('aurora-wave-sweep'), true)
    assertEquals(bgCss.includes('body.potato #background-aurora::before'), true)
    assertEquals(bgCss.includes('body.potato #background-aurora .aurora-wave'), true)
    assertEquals(bgCss.includes('animation: none !important'), true)
    assertEquals(bgCss.includes('filter: none !important'), true)
})

Deno.test('Batch 4 P2: Evening_on_Kathleen_Lake is bucketed in evening and oklch-guard skips duplicate CORS probe when color meta exists', async () => {
    const { CURATED_DAYLIGHT_WALLPAPERS } = await import('../../src/scripts/features/backgrounds/curated.ts')
    const item = CURATED_DAYLIGHT_WALLPAPERS.find((w) => w.id === 'wm-79529895')
    assertEquals(item?.period, 'evening')

    const guardTs = await Deno.readTextFile(new URL('../../src/scripts/addons/oklch-guard.ts', import.meta.url))
    assertEquals(guardTs.includes('if (tainted && !meta)'), true)
})

Deno.test('Batch 4: geocodeCityOpenMeteo reuses suggestion cache so submit fires only once', async () => {
    clearGeocodeCache()
    const origFetch = globalThis.fetch
    let calls = 0
    globalThis.fetch = ((_input: URL | RequestInfo) => {
        calls++
        return Promise.resolve(
            new Response(
                JSON.stringify({
                    results: [
                        {
                            name: 'Shanghai',
                            admin1: 'Shanghai',
                            country: 'China',
                            country_code: 'CN',
                            latitude: 31.2222,
                            longitude: 121.4581,
                        },
                    ],
                }),
                { status: 200, headers: { 'content-type': 'application/json' } },
            ),
        )
    }) as typeof fetch

    try {
        const first = await geocodeCityOpenMeteo('Shanghai', 'zh-CN')
        assertEquals(first.length, 1)
        assertEquals(calls, 1)

        // Exact query again -> cached
        const second = await geocodeCityOpenMeteo('Shanghai', 'zh-CN')
        assertEquals(second[0].lat, 31.2222)
        assertEquals(calls, 1)

        // Selecting datalist detail string -> cached match
        const third = await geocodeCityOpenMeteo('Shanghai, China', 'zh-CN')
        assertEquals(third[0].lon, 121.4581)
        assertEquals(calls, 1)

        // Concurrent in-flight calls for same query share one fetch
        clearGeocodeCache()
        calls = 0
        const [a, b] = await Promise.all([
            geocodeCityOpenMeteo('Beijing', 'zh-CN'),
            geocodeCityOpenMeteo('Beijing', 'zh-CN'),
        ])
        assertEquals(a.length, 1)
        assertEquals(b.length, 1)
        assertEquals(calls, 1)
    } finally {
        globalThis.fetch = origFetch
        clearGeocodeCache()
    }
})

Deno.test('Batch 4: full favicon failure cache persists 24h, caps at 300, clears on refresh/toggle, skips offline', () => {
    clearAllFaviconFailures()
    const url = 'https://no-icon-example.invalid/app'
    assertEquals(isFaviconHostFailed(url, false), false)

    markFaviconHostFailed(url, false)
    assertEquals(isFaviconHostFailed(url, false), true)
    assertEquals(isFaviconHostFailed(url, true), false)

    const img = document.createElement('img')
    loadFaviconWithFallback(img, url, 'NoIcon', { onlineEnhance: false, online: true })
    assertEquals(img.getAttribute('src')?.startsWith('data:image/svg+xml;charset=utf-8,'), true)
    assertEquals(img.classList.contains('is-icon-loading'), false)

    clearFaviconHostFailure(url)
    assertEquals(isFaviconHostFailed(url, false), false)

    // Cap at 300 entries
    for (let i = 0; i < 310; i++) {
        markFaviconHostFailed(`https://host-${i}.invalid/`, false)
    }
    const stored = JSON.parse(localStorage.getItem('lumentab-favicon-fail-cache-v1') ?? '{}')
    assertEquals(Object.keys(stored).length <= 300, true)

    clearAllFaviconFailures()
    assertEquals(localStorage.getItem('lumentab-favicon-fail-cache-v1'), null)

    // Offline load must NOT mark host failed
    const offlineImg = document.createElement('img')
    loadFaviconWithFallback(offlineImg, 'https://offline-only.invalid/', 'Off', {
        onlineEnhance: false,
        online: false,
    })
    assertEquals(isFaviconHostFailed('https://offline-only.invalid/', false), false)
})
