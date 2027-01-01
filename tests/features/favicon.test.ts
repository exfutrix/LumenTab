import { assertEquals } from '@std/assert'
import {
    BUNDLED_BRAND_ICONS,
    getAppleTouchFallback,
    getBundledIconUrl,
    getDirectFaviconUrl,
} from '../../src/scripts/features/links/favicon.ts'

Deno.test('bundled brand icons resolve by hostname suffix without network', () => {
    assertEquals(getBundledIconUrl('https://chatgpt.com/c/123'), 'src/assets/brands/chatgpt.png')
    assertEquals(getBundledIconUrl('https://www.youtube.com/watch?v=1'), 'src/assets/brands/youtube.png')
    assertEquals(getBundledIconUrl('https://www.google.com/search'), 'src/assets/brands/google.ico')
    assertEquals(getBundledIconUrl('https://gemini.google.com/app'), 'src/assets/brands/gemini.svg')
    assertEquals(getBundledIconUrl('https://evilchatgpt.com/'), '')
    assertEquals(getBundledIconUrl('https://translate.google.com/'), 'src/assets/brands/translate.ico')
    assertEquals(getBundledIconUrl('https://maps.google.com/'), '')
    assertEquals(getDirectFaviconUrl('https://example.org/a/b?x=1'), 'https://example.org/favicon.ico')
})

Deno.test('every bundled icon file exists on disk', async () => {
    for (const file of new Set(Object.values(BUNDLED_BRAND_ICONS).filter(Boolean))) {
        const info = await Deno.stat(`src/assets/brands/${file}`)
        assertEquals(info.isFile, true, file)
    }
})

Deno.test('apple-touch fallback only for same-origin favicon.ico', () => {
    assertEquals(getAppleTouchFallback('https://a.com/favicon.ico?r=1'), 'https://a.com/apple-touch-icon.png')
    assertEquals(getAppleTouchFallback('src/assets/brands/x.png'), '')
})
