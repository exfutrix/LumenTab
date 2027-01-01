import { assertEquals } from '@std/assert'
import '../init.ts'

const { validateSearchTemplate } = await import('../../src/scripts/features/searchbar.ts')
const { resolveFallbackSearch } = await import('../../src/scripts/addons/spotlight.ts')

Deno.test('Spotlight fallback search uses configured engine URL', () => {
    const res = resolveFallbackSearch('lumentab', { engine: 'ddg', newtab: true }, false)
    assertEquals(res.url, 'https://duckduckgo.com/?q=lumentab')
    assertEquals(res.useBrowserSearch, undefined)
})

Deno.test('Spotlight fallback search encodes query parameters safely', () => {
    const res = resolveFallbackSearch('a & b', { engine: 'bing' }, false)
    assertEquals(res.url, 'https://www.bing.com/search?q=a%20%26%20b')
})

Deno.test('Spotlight fallback search uses browser default API when granted', () => {
    const res = resolveFallbackSearch('hello', { engine: 'default' }, true)
    assertEquals(res.useBrowserSearch, true)
    assertEquals(res.url, undefined)
})

Deno.test('Spotlight default engine falls back to Google when search permission is missing', () => {
    const res = resolveFallbackSearch('lumentab', { engine: 'default' }, false)
    assertEquals(res.url, 'https://www.google.com/search?q=lumentab')
    assertEquals(res.useBrowserSearch, undefined)
})

Deno.test('Spotlight custom engine accepts valid http(s) %s templates', () => {
    assertEquals(validateSearchTemplate('https://example.com/search?q=%s'), {
        ok: true,
        value: 'https://example.com/search?q=%s',
    })
    const res = resolveFallbackSearch('deno', { engine: 'custom', request: 'https://example.com/search?q=%s' }, false)
    assertEquals(res.url, 'https://example.com/search?q=deno')
})

Deno.test('Search template validator and Spotlight block unsafe javascript: and data: templates', () => {
    assertEquals(validateSearchTemplate('javascript:%s').ok, false)
    assertEquals(validateSearchTemplate('data:text/html,%s').ok, false)
    assertEquals(validateSearchTemplate('https://example.com/no-placeholder').ok, false)
    assertEquals(validateSearchTemplate('https://example.com/?q=a %s').ok, false)

    const jsRes = resolveFallbackSearch('hello', { engine: 'custom', request: 'javascript:%s' }, false)
    assertEquals(jsRes.url, 'https://www.google.com/search?q=hello')
    const dataRes = resolveFallbackSearch('hello', { engine: 'custom', request: 'data:text/html,%s' }, false)
    assertEquals(dataRes.url, 'https://www.google.com/search?q=hello')
})
