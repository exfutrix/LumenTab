import { assert, assertEquals } from '@std/assert'
import '../init.ts'

// Import script after test init, document needs to be loaded first
import { CURRENT_VERSION, SYNC_DEFAULT } from '../../src/scripts/defaults.ts'
import { filterData, isLumenTabExportData } from '../../src/scripts/compatibility/apply.ts'
import type { Link, LinkElem } from '../../src/types/shared.ts'

const defaults = structuredClone(SYNC_DEFAULT)

Deno.test('Global exists', () => {
    assert(globalThis.document)
})

Deno.test({
    name: 'Filter imports is working',
    sanitizeOps: false,
    sanitizeResources: false,
    fn: () => {
        filterData('import', defaults, {})
    },
})

Deno.test('Current version small import', () => {
    const config = filterData('import', defaults, {
        time: false,
        main: false,
        lang: 'en',
    })

    assert(defaults.time !== config.time)
    assert(defaults.main !== config.main)
    assert(defaults.lang === config.lang)
})

Deno.test('1.10.0', async (t) => {
    const text = Deno.readTextFileSync('./tests/compatibility/configs/10.0.0.json')
    const old = JSON.parse(text)
    const res = filterData('import', defaults, old)

    await t.step('Links', async (t) => {
        const allkeys = Object.keys(res)
        const linkkeys = allkeys.filter(
            (key) => key.length === 11 && key.includes('links'),
        )

        await t.step('Correct fields', () => {
            assert(res.links === undefined)
            assert(linkkeys.length > 0)
        })

        await t.step('Correct values', () => {
            const str = JSON.stringify(res)
            assert(str.includes('https://www.youtube.com/'))
            assert(str.includes('https://api.faviconkit.com/www.youtube.com/144'))
        })

        await t.step('Valid links', () => {
            const key = linkkeys[0]
            const link = res[key] as Link

            assert(
                typeof link._id === 'string',
                `Link id is "${link._id}"`,
            )

            assert(
                typeof link.order === 'number',
                `Link order is "${link.order}"`,
            )

            assert(
                link.parent === 'default',
                `Link parent is "${link.parent}"`,
            )
        })
    })

    await t.step('Clock', () => {
        assert(res.dateformat === 'us')
    })

    await t.step('Backgrounds', () => {
        assert(old.background_blur === res.backgrounds.blur)
    })

    await t.step('Searchbar', async (t) => {
        await t.step('Engine', () => {
            assert(old.searchbar_engine === res.searchbar.engine)
        })

        await t.step('New tab', () => {
            assert(old.searchbar_newtab === res.searchbar.newtab)
        })
    })

    await t.step('Hide', () => {
        assert(Array.isArray(res.hide) === false)
    })

    await t.step('Review', () => {
        assert(res.review === -1)
    })
})

Deno.test('20.4.2', async (t) => {
    const text = Deno.readTextFileSync('./tests/compatibility/configs/20.4.2.json')
    const old = JSON.parse(text)
    const res = filterData('import', defaults, old)

    await t.step('Backgrounds', async (t) => {
        await t.step('Local type', () => {
            assert(res.backgrounds.type === 'files')
        })

        await t.step('Blur', () => {
            assert(old.background_blur === res.backgrounds.blur)
        })

        await t.step('Bright', () => {
            assert(old.background_bright === res.backgrounds.bright)
        })

        await t.step('Unsplash collection', () => {
            assert(old.unsplash.collection === res.backgrounds.queries['unsplash-images-collections'])
        })

        await t.step('Frequency', () => {
            assert(old.unsplash.every === res.backgrounds.frequency)
        })
    })

    await t.step('Links', async (t) => {
        await t.step('Link groups', () => {
            for (const group of res.linkgroups.groups) {
                assert(old.linkgroups.groups.includes(group))
            }
        })
    })
})

Deno.test('20.4.2-default', async (t) => {
    const text = Deno.readTextFileSync('./tests/compatibility/configs/20.4.2-default.json')
    const old = JSON.parse(text)
    const res = filterData('import', defaults, old)

    await t.step('Keep default link groups', () => {
        assert(JSON.stringify(res.linkgroups.groups) === `["default"]`)
    })
})

Deno.test('LumenTab 1.0.0 export round-trip preserves full config without legacy corruption', async (t) => {
    const legacy10 = JSON.parse(Deno.readTextFileSync('./tests/compatibility/configs/10.0.0.json'))
    const legacy20 = JSON.parse(Deno.readTextFileSync('./tests/compatibility/configs/20.4.2.json'))

    await t.step('isLumenTabExportData distinguishes LumenTab 1.x from legacy Bonjourr configs', () => {
        assertEquals(isLumenTabExportData(legacy10), false)
        assertEquals(isLumenTabExportData(legacy20), false)
        assertEquals(isLumenTabExportData({ time: false, lang: 'en' }), false)
        assertEquals(
            isLumenTabExportData({
                ...structuredClone(SYNC_DEFAULT),
                about: { browser: 'chrome', version: '1.0.0' },
            }),
            true,
        )
        assertEquals(
            isLumenTabExportData({
                about: { browser: 'chrome', version: '1.0.0' },
                background_type: 'local',
            } as Partial<typeof SYNC_DEFAULT>),
            false,
        )
    })

    await t.step('Round-trip preserves customized sync fields and strips lumentabAddons', () => {
        const exported = {
            ...structuredClone(SYNC_DEFAULT),
            about: { browser: 'chrome' as const, version: '1.0.0' },
            lang: 'en' as const,
            dark: 'enable' as const,
            css: '/* lumen-roundtrip */',
            review: 0,
            greetingscustom: {
                morning: 'Good morning',
                afternoon: 'Good afternoon',
                evening: 'Good evening',
                lateevening: 'Custom late evening',
                night: 'Good night',
            },
            linkgroups: {
                on: true,
                selected: 'work',
                groups: ['default', 'work'],
                pinned: ['work'],
                synced: [],
            },
            notes: {
                on: true,
                width: 48,
                opacity: 0.25,
                align: 'left' as const,
                text: 'hello notes',
            },
            linksabc123: {
                _id: 'linksabc123',
                order: 0,
                parent: 'work',
                title: 'Example',
                url: 'https://example.com/',
            },
            linksdef456: {
                _id: 'linksdef456',
                order: 1,
                parent: 'default',
                title: 'Default Site',
                url: 'https://default.example/',
            },
            lumentabAddons: {
                version: 1,
                spotlight: { onboarded: true },
            },
        }

        const res = filterData('import', structuredClone(defaults), exported as unknown as Partial<typeof defaults>)

        assertEquals(res.about.version, CURRENT_VERSION)
        assertEquals('lumentabAddons' in res, false)
        assertEquals(res.lang, 'en')
        assertEquals(res.dark, 'enable')
        assertEquals(res.css, '/* lumen-roundtrip */')
        assertEquals(res.review, 0)
        assertEquals(res.greetingscustom.lateevening, 'Custom late evening')
        assertEquals(res.linkgroups.groups, ['default', 'work'])
        assertEquals(res.linkgroups.pinned, ['work'])
        assertEquals(res.notes?.text, 'hello notes')
        assertEquals((res.linksabc123 as LinkElem | undefined)?.url, 'https://example.com/')
        assertEquals((res.linksdef456 as LinkElem | undefined)?.url, 'https://default.example/')
    })

    await t.step(
        'Importing a 2-link full backup replaces a 4-link profile without keeping stale links or hide flags',
        () => {
            const current = {
                ...structuredClone(SYNC_DEFAULT),
                hide: { clock: true },
                links1: { _id: 'links1', order: 0, parent: 'default', title: 'One', url: 'https://example.com/1' },
                links2: { _id: 'links2', order: 1, parent: 'default', title: 'Two', url: 'https://example.com/2' },
                links3: { _id: 'links3', order: 2, parent: 'default', title: 'Three', url: 'https://example.com/3' },
                links4: { _id: 'links4', order: 3, parent: 'default', title: 'Four', url: 'https://example.com/4' },
            }
            const backup2 = {
                ...structuredClone(SYNC_DEFAULT),
                about: { browser: 'chrome' as const, version: '1.0.0' },
                hide: {},
                links1: { _id: 'links1', order: 0, parent: 'default', title: 'One', url: 'https://example.com/1' },
                links2: { _id: 'links2', order: 1, parent: 'default', title: 'Two', url: 'https://example.com/2' },
            }

            const res = filterData(
                'import',
                current as unknown as typeof defaults,
                backup2 as unknown as Partial<typeof defaults>,
            )
            const linkKeys = Object.keys(res).filter((k) => /^links\d+$/.test(k)).sort()
            assertEquals(linkKeys, ['links1', 'links2'])
            assertEquals(res.hide?.clock, undefined)
        },
    )
})
