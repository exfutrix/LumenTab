import { assertEquals } from '@std/assert'
import '../init.ts'

import { filterData } from '../../src/scripts/compatibility/apply.ts'
import { newLinkIcons } from '../../src/scripts/compatibility/filters.ts'
import { SYNC_DEFAULT } from '../../src/scripts/defaults.ts'
import type { LinkElem } from '../../src/types/shared.ts'
import type { Sync } from '../../src/types/sync.ts'

Deno.test('Batch 1: firefox.json declares optional data_collection_permissions cleanly', () => {
    const manifest = JSON.parse(Deno.readTextFileSync('./src/manifests/firefox.json'))
    assertEquals(manifest.permissions, ['storage'])
    assertEquals(manifest.browser_specific_settings.gecko.strict_min_version, '140.0')
    assertEquals(manifest.browser_specific_settings.gecko.data_collection_permissions, {
        required: ['none'],
        optional: ['locationInfo', 'authenticationInfo', 'websiteActivity'],
    })
})

Deno.test('Batch 1: newLinkIcons never constructs services.bonjourr.fr URLs', () => {
    const sample = {
        linksabc123: {
            _id: 'linksabc123',
            order: 0,
            title: 'Example',
            url: 'https://example.com/secret',
            icon: '1700000000000',
        },
        linksdef456: {
            _id: 'linksdef456',
            order: 1,
            title: 'Legacy',
            url: 'https://legacy.example.org',
            icon: 'https://services.bonjourr.fr/favicon/blob/https://legacy.example.org',
        },
        linksghi789: {
            _id: 'linksghi789',
            order: 2,
            title: 'Custom',
            url: 'https://custom.example.org',
            icon: 'https://cdn.example.org/icon.png',
        },
    } as unknown as Partial<Sync>

    const migrated = newLinkIcons(sample)
    const link1 = migrated.linksabc123 as LinkElem
    const link2 = migrated.linksdef456 as LinkElem
    const link3 = migrated.linksghi789 as LinkElem

    assertEquals(link1.icon, { type: 'auto', value: undefined })
    assertEquals(link2.icon, { type: 'auto', value: undefined })
    assertEquals(link3.icon, { type: 'url', value: 'https://cdn.example.org/icon.png' })
    assertEquals(JSON.stringify(migrated).includes('services.bonjourr.fr'), false)
})

Deno.test('Batch 1: legacy import retires searchbar widget while keeping engine preference', () => {
    const base = structuredClone(SYNC_DEFAULT)
    const legacy = {
        about: { browser: 'chrome', version: '20.4.2' },
        searchbar: {
            on: true,
            engine: 'ddg',
            newtab: true,
            request: '',
            suggestions: true,
            placeholder: 'Search',
        },
        move: {
            selection: 'single',
            layouts: {
                single: {
                    grid: [['time'], ['searchbar'], ['main'], ['quicklinks']],
                    items: { searchbar: { box: 'center', text: 'center' } },
                },
            },
        },
        linkgroups: base.linkgroups,
        backgrounds: base.backgrounds,
    } as unknown as Partial<Sync>

    const result = filterData('import', base, legacy)
    assertEquals(result.searchbar.on, false)
    assertEquals(result.searchbar.engine, 'ddg')
    assertEquals(result.searchbar.newtab, true)
    assertEquals(result.move.layouts.single?.grid.flat().includes('searchbar' as never), false)
    assertEquals('searchbar' in (result.move.layouts.single?.items ?? {}), false)
})

Deno.test('Batch 1: displayWeather clears is-needs-city immediately and re-localizes from weather_code', async () => {
    document.body.innerHTML = `
        <a id="weather" class="wait init is-needs-city" style="cursor: pointer">
            <p id="description">
                <span id="current"><span id="current-desc">点击设置天气城市</span><span id="current-temp"><span id="current-a"></span><span class="temp" id="current-temp-a"><span class="temp-value"></span><span class="temp-unit"></span></span><span id="current-b"></span><span class="temp" id="current-temp-b"><span class="temp-value"></span><span class="temp-unit"></span></span></span></span>
                <span id="forecast"><span id="forecast-a"></span><span class="temp"><span class="temp-value"></span><span class="temp-unit"></span></span><span id="forecast-b"></span></span>
                <span id="dotContainer"></span>
            </p>
            <div id="tempContainer"><svg class="weather-icon"><use href=""></use></svg><span class="temp"><span class="temp-value"></span><span class="temp-unit"></span></span></div>
        </a>
    `

    const { displayWeather } = await import('../../src/scripts/features/weather/display.ts')
    const { setTranslationCache } = await import('../../src/scripts/utils/translations.ts')
    const now = Date.now()
    const lastWeather = {
        temp: 18,
        feels_like: 17,
        forecasted_high: 22,
        forecasted_timestamp: now,
        sunrise: now - 3600_000,
        sunset: now + 3600_000,
        icon_id: 'clearsky',
        weather_code: 0,
        description: '晴',
        timestamp: now,
        link: '',
    }

    const prevChrome = (globalThis as { chrome?: unknown }).chrome
    ;(globalThis as { chrome?: unknown }).chrome = {
        storage: { local: { remove: () => Promise.resolve() } },
    }
    try {
        await setTranslationCache('zh-CN', { translations: { lang: 'zh-CN' } } as never)
        displayWeather(SYNC_DEFAULT.weather, lastWeather)
        const weatherEl = document.getElementById('weather')!
        assertEquals(weatherEl.classList.contains('is-needs-city'), false)
        assertEquals(weatherEl.classList.contains('is-offline'), false)
        assertEquals(document.getElementById('current-desc')?.textContent, '晴')

        await setTranslationCache('en', { translations: { lang: 'en' } } as never)
        displayWeather(SYNC_DEFAULT.weather, lastWeather)
        assertEquals(document.getElementById('current-desc')?.textContent, 'Clear')
    } finally {
        ;(globalThis as { chrome?: unknown }).chrome = prevChrome
    }
})
