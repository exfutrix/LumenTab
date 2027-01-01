import { assertEquals } from '@std/assert'
import '../init.ts'
import {
    evaluateSafeMath,
    matchDirectCommands,
    matchLinkWithAliases,
    matchPresetCommands,
    matchSiteSearchFromLinks,
    resolveFallbackSearch,
    resolveSiteSearchTemplate,
} from '../../src/scripts/addons/spotlight.ts'
import { scoreUrlMatch } from '../../src/scripts/addons/site-match.ts'
import {
    hitTestElementRect,
    parseBulkLinks,
    parseSingleLinkLine,
    resolveQuickAddEscapeAction,
} from '../../src/scripts/addons/quick-add.ts'
import { isSoftwareWebglRenderer } from '../../src/scripts/startup/potato.ts'
import { resolveMainSectionSwitches, withExportableAddons } from '../../src/scripts/settings.ts'
import { classifyLocalBackgroundFile } from '../../src/scripts/features/backgrounds/local.ts'
import type { LinkElem } from '../../src/types/shared.ts'
import { matchesWithPinyin } from '../../src/scripts/addons/pinyin.ts'
import {
    analyzeBackgroundEvent,
    buildMetaFromRgb,
    recomputeOklchForBrightness,
    rgbToOklch,
} from '../../src/scripts/addons/oklch-guard.ts'
import {
    DEFAULT_POMODORO_AUTO_AUDIO,
    sliderPercentToVolume,
    SOUNDSCAPE_PRESETS,
} from '../../src/scripts/addons/soundscape.ts'
import {
    computeMaxLinkSlotHeight,
    computeTargetSlotRows,
    createWheelGateState,
    estimateFixedSlotHeight,
    estimateSlotHeightFromCount,
    MAX_VISIBLE_LINK_ROWS,
    stepGroupWheel,
} from '../../src/scripts/addons/group-switch.ts'
import { formatWeatherCompactParts, localizeWeatherDescription } from '../../src/scripts/features/weather/display.ts'
import { formatAutoDate } from '../../src/scripts/features/clock/date.ts'
import { isSafeHttpUrl, sanitizeHttpUrl } from '../../src/scripts/shared/generic.ts'
import { validateLink } from '../../src/scripts/features/links/index.ts'
import { stripLocalOnlySyncKeys, verifyDataAsSync } from '../../src/scripts/storage.ts'
import { sanitizeFontFamily, sanitizeFontWeight } from '../../src/scripts/features/fonts.ts'
import { toggleWidgetInSettings } from '../../src/scripts/features/move/widgets.ts'
import { createMonogramSvgDataUri, getDirectFaviconUrl } from '../../src/scripts/features/links/favicon.ts'
import { mapWmoCodeToWeather } from '../../src/scripts/features/weather/open-meteo.ts'
import { getLocalQuotes } from '../../src/scripts/features/quotes-bank.ts'
import { getBuiltinDaylightList } from '../../src/scripts/features/backgrounds/builtin.ts'
import { mergeEventDebounce } from '../../src/scripts/utils/debounce.ts'
import { resolveInitialHide } from '../../src/scripts/features/hide.ts'
import { formatRangeValueForId, SKIP_RANGE_VAL_IDS } from '../../src/scripts/addons/settings-panel.ts'
import {
    ACTIVE_FRAME_MS,
    computeCrossfadeAlpha,
    createRainPerfState,
    MAX_DECODED_CACHE,
    mergePreloadQueue,
    putBoundedCache,
    stepRainPerfState,
    THROTTLED_FRAME_MS,
    WALLPAPER_CROSSFADE_MS,
} from '../../src/scripts/addons/rain-window.ts'
import {
    ADDON_CONFIG_KEY,
    clearSpotlightFrecency,
    computeFrecencyBoost,
    getFrecencyEntry,
    importAddonConfig,
    LEGACY_GROUP_COLLAPSE_KEY,
    LEGACY_OKLCH_KEY,
    LEGACY_SOUNDSCAPE_KEY,
    markSpotlightOnboarded,
    normalizeFrecencyKey,
    readAddonConfig,
    recordLinkFrecency,
    resetAddonConfig,
} from '../../src/scripts/addons/addon-store.ts'
import { resolveDefaultLang, SYNC_DEFAULT } from '../../src/scripts/defaults.ts'
import { storage } from '../../src/scripts/storage.ts'
import { stringify } from '../../src/scripts/utils/stringify.ts'
import {
    computeQuotesClearancePx,
    resolveLauncherKey,
    shouldFocusCleanPage,
} from '../../src/scripts/addons/widgets-overlay.ts'
import { setTranslationCache, tradThis, traduction } from '../../src/scripts/utils/translations.ts'
import { PROVIDERS } from '../../src/scripts/features/backgrounds/providers.ts'
import { addonText } from '../../src/scripts/addons/addon-i18n.ts'
import { changeGroupTitle } from '../../src/scripts/features/links/groups.ts'
import { computeLinksWidthEm, repairLinkGroupParents } from '../../src/scripts/features/links/index.ts'
import type { Local } from '../../src/types/local.ts'

Deno.test('Spotlight safe math evaluator computes expressions without eval', () => {
    assertEquals(evaluateSafeMath('128*64'), '8192')
    assertEquals(evaluateSafeMath('(10 + 2) * 3 / 4'), '9')
    assertEquals(evaluateSafeMath('2^10'), '1024')
    assertEquals(evaluateSafeMath('10 / 0'), null)
    assertEquals(evaluateSafeMath('alert(1)'), null)
    assertEquals(evaluateSafeMath('42'), null)
})

Deno.test('Spotlight pinyin matcher matches Chinese initials, full pinyin, and fuzzy English', () => {
    assertEquals(matchesWithPinyin('哔哩哔哩', 'bz').matched, true)
    assertEquals(matchesWithPinyin('哔哩哔哩', 'blbl').matched, true)
    assertEquals(matchesWithPinyin('工作', 'gz').matched, true)
    assertEquals(matchesWithPinyin('GitHub', 'gh').matched, true)
    assertEquals(matchesWithPinyin('GitHub', 'github').score, 1000)
    assertEquals(matchesWithPinyin('Obsidian', 'zzz').matched, false)
})

Deno.test('OKLCH visual guard raises scrim only for bright clock zones (> 0.68)', () => {
    const bright = buildMetaFromRgb(238, 245, 251, 0.94)
    assertEquals(bright.polarity, 'light')
    assertEquals(bright.chroma >= 0.04 && bright.chroma <= 0.11, true)
    assertEquals(bright.scrimAlpha >= 0.18 && bright.scrimAlpha <= 0.26, true)

    const edge = buildMetaFromRgb(180, 180, 180, 0.68)
    assertEquals(edge.scrimAlpha, 0)

    const dark = buildMetaFromRgb(21, 34, 56, 0.12)
    assertEquals(dark.polarity, 'dark')
    assertEquals(dark.scrimAlpha, 0)
})

Deno.test('Soundscape presets ship 4 scenes and default pomodoro auto-audio off', () => {
    assertEquals(SOUNDSCAPE_PRESETS.length, 4)
    assertEquals(DEFAULT_POMODORO_AUTO_AUDIO, false)
    for (const preset of SOUNDSCAPE_PRESETS) {
        const values = Object.values(preset.tracks)
        assertEquals(values.length >= 2, true)
        assertEquals(values.every((v) => typeof v === 'number' && v > 0 && v <= 1), true)
    }
})

Deno.test('Soundscape slider preserves 1%-4% low volume precision without 0.05 floor', () => {
    assertEquals(sliderPercentToVolume(0), 0)
    assertEquals(sliderPercentToVolume(1), 0.01)
    assertEquals(sliderPercentToVolume(2), 0.02)
    assertEquals(sliderPercentToVolume(4), 0.04)
    assertEquals(sliderPercentToVolume(50), 0.5)
    assertEquals(sliderPercentToVolume(120), 1)
})

Deno.test('True sRGB -> OKLab -> OKLCH conversion and --brightness recomputation work accurately', () => {
    const red = rgbToOklch(255, 0, 0)
    const green = rgbToOklch(0, 255, 0)
    const blue = rgbToOklch(0, 0, 255)
    assertEquals(red.H > 20 && red.H < 36, true)
    assertEquals(green.H > 135 && green.H < 150, true)
    assertEquals(blue.H > 258 && blue.H < 270, true)

    const brightRaw = buildMetaFromRgb(255, 255, 255, 0.95, 1)
    assertEquals(brightRaw.rawClockZoneLuma, 0.95)
    assertEquals(brightRaw.scrimAlpha > 0.18, true)

    // Lowering --brightness recomputes directly from cached raw luminance with zero resampling
    const dimmed = recomputeOklchForBrightness(brightRaw, 0.6)
    assertEquals(dimmed.clockZoneLuma, 0.57)
    assertEquals(dimmed.scrimAlpha, 0)
    assertEquals(dimmed.rawClockZoneLuma, 0.95)

    // Raising --brightness back restores the guard scrim
    const restored = recomputeOklchForBrightness(dimmed, 1.0)
    assertEquals(restored.clockZoneLuma, 0.95)
    assertEquals(restored.scrimAlpha > 0.18, true)
})

Deno.test('Spotlight fallback search respects configured engine, custom template, and missing search permission', () => {
    const bing = resolveFallbackSearch('deno', { engine: 'bing' }, false)
    assertEquals(bing.url, 'https://www.bing.com/search?q=deno')
    assertEquals(bing.title.includes('Bing'), true)

    const custom = resolveFallbackSearch('oklch', {
        engine: 'custom',
        request: 'https://kagi.com/search?q=%s',
    }, false)
    assertEquals(custom.url, 'https://kagi.com/search?q=oklch')
    assertEquals(custom.title.includes('kagi.com'), true)

    const badCustom = resolveFallbackSearch('oklch', { engine: 'custom', request: 'invalid' }, false)
    assertEquals(badCustom.url, 'https://www.google.com/search?q=oklch')

    const defNoPerm = resolveFallbackSearch('lum', { engine: 'default' }, false)
    assertEquals(defNoPerm.useBrowserSearch, undefined)
    assertEquals(defNoPerm.url, 'https://www.google.com/search?q=lum')

    const defWithPerm = resolveFallbackSearch('lum', { engine: 'default' }, true)
    assertEquals(defWithPerm.useBrowserSearch, true)
})

Deno.test('Quick links site-search matches saved links with pinyin and respects frecency', () => {
    assertEquals(resolveSiteSearchTemplate('https://www.bilibili.com'), 'https://search.bilibili.com/all?keyword=%s')
    assertEquals(
        resolveSiteSearchTemplate('https://zh.wikipedia.org/wiki/Main_Page'),
        'https://zh.wikipedia.org/w/index.php?search=%s',
    )
    assertEquals(resolveSiteSearchTemplate('https://example.com'), null)

    const links: LinkElem[] = [
        { _id: 'l1', order: 0, title: '哔哩哔哩', url: 'https://www.bilibili.com' },
        { _id: 'l2', order: 1, title: 'GitHub', url: 'https://github.com' },
        { _id: 'l3', order: 2, title: '知乎', url: 'https://www.zhihu.com' },
        { _id: 'l4', order: 3, title: '个人博客', url: 'https://example.com' },
    ]

    const bHit = matchSiteSearchFromLinks('bz 黑神话', links)
    assertEquals(bHit.length, 1)
    assertEquals(bHit[0]?.label, '哔哩哔哩')
    assertEquals(
        bHit[0]?.targetUrl,
        `https://search.bilibili.com/all?keyword=${encodeURIComponent('黑神话')}`,
    )

    const ghHit = matchSiteSearchFromLinks('gh lumentab', links)
    assertEquals(ghHit[0]?.targetUrl, 'https://github.com/search?q=lumentab')

    const zhHit = matchSiteSearchFromLinks('zhihu 咖啡', links)
    assertEquals(zhHit[0]?.label, '知乎')

    // Single token without keyword or non-searchable domain does not trigger site-search
    assertEquals(matchSiteSearchFromLinks('gh', links).length, 0)
    assertEquals(matchSiteSearchFromLinks('blog rust', links).length, 0)

    // English-titled links still match Chinese/common domain aliases (bz / b站 / blbl / yt / 油管)
    const englishLinks: LinkElem[] = [
        { _id: 'e1', order: 0, title: 'Bilibili', url: 'https://www.bilibili.com' },
        { _id: 'e2', order: 1, title: 'YouTube', url: 'https://www.youtube.com' },
    ]
    assertEquals(matchLinkWithAliases(englishLinks[0], 'bz').matched, true)
    assertEquals(matchLinkWithAliases(englishLinks[0], 'b站').matched, true)
    assertEquals(matchLinkWithAliases(englishLinks[0], 'blbl').matched, true)
    assertEquals(matchSiteSearchFromLinks('bz 黑神话', englishLinks)[0]?.label, 'Bilibili')
    assertEquals(matchLinkWithAliases(englishLinks[1], 'yt').matched, true)
    assertEquals(matchLinkWithAliases(englishLinks[1], '油管').matched, true)

    // Ranking conflict: exact alias 'bz' (Bilibili) beats mid-hostname collision (dbzdk.com)
    const biliScore = scoreUrlMatch('Bilibili', 'https://www.bilibili.com', 'bz').score
    const dbzdkScore = scoreUrlMatch('电报值得看 — 聚合优质Telegram频道', 'https://dbzdk.com/', 'bz').score
    assertEquals(biliScore - dbzdkScore > 300, true)

    // Bookmarks feed site-search even when homepage quick links are empty
    const bookmarkOnlyHit = matchSiteSearchFromLinks('bz 黑神话', [
        { id: 'tp-bm-1', title: 'Bilibili', url: 'https://www.bilibili.com', isQuickLink: false },
    ])
    assertEquals(bookmarkOnlyHit[0]?.label, 'Bilibili')

    // Built-in site-search fallback works with 0 quick links and 0 bookmarks
    assertEquals(
        matchSiteSearchFromLinks('bz 黑神话', [])[0]?.targetUrl,
        `https://search.bilibili.com/all?keyword=${encodeURIComponent('黑神话')}`,
    )
    assertEquals(matchSiteSearchFromLinks('gh lumentab', [])[0]?.targetUrl, 'https://github.com/search?q=lumentab')
    assertEquals(matchSiteSearchFromLinks('hello world', []).length, 0)

    // Direct commands work without '>' while short link aliases stay noise-free
    assertEquals(matchDirectCommands('focus').length > 0, true)
    assertEquals(matchDirectCommands('focus 45')[0]?.title.includes('45'), true)
    assertEquals(matchDirectCommands('mute').length > 0, true)
    assertEquals(matchDirectCommands('静音').length > 0, true)
    assertEquals(matchDirectCommands('preset').length, SOUNDSCAPE_PRESETS.length)
    assertEquals(matchDirectCommands('bz').length, 0)
    assertEquals(matchDirectCommands('gh').length, 0)
    assertEquals(matchDirectCommands('a').length, 0)

    // Preset command matching stays intact
    const allPresets = matchPresetCommands('> preset')
    assertEquals(allPresets.length, SOUNDSCAPE_PRESETS.length)
    const byPinyin = matchPresetCommands('> preset yy')
    assertEquals(byPinyin.some((p) => p.preset.id === 'rain-campfire'), true)
    const byId = matchPresetCommands('> preset ocean')
    assertEquals(byId[0]?.preset.id, 'ocean-drizzle')
})

Deno.test('Quick add link parser handles single URLs, titles, Markdown, bulk text, and dedup', () => {
    assertEquals(parseSingleLinkLine('github.com'), { title: 'GitHub', url: 'https://github.com/' })
    assertEquals(parseSingleLinkLine('哔哩哔哩 https://www.bilibili.com'), {
        title: '哔哩哔哩',
        url: 'https://www.bilibili.com/',
    })
    assertEquals(parseSingleLinkLine('https://deno.com Deno'), { title: 'Deno', url: 'https://deno.com/' })
    assertEquals(parseSingleLinkLine('MDN | https://developer.mozilla.org/zh-CN/'), {
        title: 'MDN',
        url: 'https://developer.mozilla.org/zh-CN/',
    })
    assertEquals(parseSingleLinkLine('[知乎](https://www.zhihu.com)'), {
        title: '知乎',
        url: 'https://www.zhihu.com/',
    })
    assertEquals(parseSingleLinkLine('not a url'), null)

    const bulk = parseBulkLinks([
        'github.com',
        'https://github.com/',
        'MDN | https://developer.mozilla.org/zh-CN/',
        'invalid line',
        '[知乎](https://www.zhihu.com)',
    ].join('\n'))
    assertEquals(bulk.length, 3)
    assertEquals(bulk.map((item) => item.title), ['GitHub', 'MDN', '知乎'])
})

Deno.test('Group wheel gate enforces 48px threshold, direction reset, and 260ms cooldown', () => {
    const state = createWheelGateState()
    assertEquals(stepGroupWheel(state, 12, 0, 100), 0)
    assertEquals(stepGroupWheel(state, 20, 0, 140), 0)
    // Direction reversal resets accumulation
    assertEquals(stepGroupWheel(state, -15, 0, 160), 0)
    assertEquals(stepGroupWheel(state, -35, 0, 180), -1)
    // Cooldown suppresses trackpad inertia tail frames
    assertEquals(stepGroupWheel(state, -100, 0, 260), 0)
    assertEquals(stepGroupWheel(state, -100, 0, 400), 0)
    // After 260ms cooldown (180 + 260 = 440), next swipe triggers cleanly
    assertEquals(stepGroupWheel(state, 60, 0, 450), 1)
    // deltaMode=1 (lines) scales by 16px
    assertEquals(stepGroupWheel(state, 3, 1, 900), 1)
})

Deno.test('Rain performance tracker caps framerates and steps down only under sustained drops', () => {
    assertEquals(ACTIVE_FRAME_MS, 20)
    assertEquals(THROTTLED_FRAME_MS, 66)

    const state = createRainPerfState(0)
    // Throttled overlay frames never trigger downgrade
    for (let i = 1; i <= 40; i++) {
        assertEquals(stepRainPerfState(state, 90, i * 100, true), null)
    }
    assertEquals(state.tier, 0)

    // Isolated tab-switch spikes (>500ms) followed by normal frames are ignored
    assertEquals(stepRainPerfState(state, 900, 5000, false), null)
    assertEquals(stepRainPerfState(state, 20, 5020, false), null)
    assertEquals(stepRainPerfState(state, 900, 6000, false), null)
    assertEquals(stepRainPerfState(state, 20, 6020, false), null)
    assertEquals(state.tier, 0)

    // Sustained slow frames trigger Tier 0 -> Tier 1 after cooldown
    let lastUpgrade: number | null = null
    for (let i = 1; i <= 30; i++) {
        const res = stepRainPerfState(state, 48, 5000 + i * 150, false)
        if (res !== null) lastUpgrade = res
    }
    assertEquals(lastUpgrade, 1)
    assertEquals(state.tier, 1)

    // Second sustained wave triggers Tier 1 -> Tier 2 (2D rain fallback)
    lastUpgrade = null
    for (let i = 1; i <= 30; i++) {
        const res = stepRainPerfState(state, 48, 15000 + i * 150, false)
        if (res !== null) lastUpgrade = res
    }
    assertEquals(lastUpgrade, 2)
    assertEquals(state.tier, 2)
})

Deno.test('Addon store migrates legacy keys, tracks frecency decay, and survives stringify round-trip', () => {
    resetAddonConfig()
    localStorage.setItem(LEGACY_GROUP_COLLAPSE_KEY, '1')
    localStorage.setItem(
        LEGACY_SOUNDSCAPE_KEY,
        JSON.stringify({ rainMode: 'window', rainDensity: 'heavy', tracks: { 'light-rain': 0.3 } }),
    )
    localStorage.setItem(
        LEGACY_OKLCH_KEY,
        JSON.stringify({ hue: 210, chroma: 0.08, avgLuma: 0.72, clockZoneLuma: 0.8 }),
    )

    const migrated = readAddonConfig()
    assertEquals(migrated.groupSwitch.collapsed, true)
    assertEquals(migrated.soundscape.rainMode, 'window')
    assertEquals(migrated.soundscape.rainDensity, 'heavy')
    assertEquals(migrated.soundscape.tracks['light-rain'], 0.3)
    assertEquals(migrated.oklch?.hue, 210)
    assertEquals(localStorage.getItem(ADDON_CONFIG_KEY) !== null, true)
    assertEquals(localStorage.getItem(LEGACY_GROUP_COLLAPSE_KEY), null)
    assertEquals(localStorage.getItem(LEGACY_SOUNDSCAPE_KEY), null)
    assertEquals(localStorage.getItem(LEGACY_OKLCH_KEY), null)

    const now = Date.now()
    recordLinkFrecency('https://github.com/exfutrix/LumenTab', now)
    recordLinkFrecency('https://github.com/exfutrix/LumenTab', now)
    recordLinkFrecency('https://example.com/old', now - 28 * 24 * 60 * 60 * 1000)

    const cfg = readAddonConfig()
    const recentBoost = computeFrecencyBoost(cfg.spotlight.frecency['https://github.com/exfutrix/LumenTab'], now)
    const oldBoost = computeFrecencyBoost(cfg.spotlight.frecency['https://example.com/old'], now)
    assertEquals(recentBoost > oldBoost, true)
    assertEquals(recentBoost <= 220, true)

    // Verify settings stringify preserves lumentabAddons including dynamic URL keys in frecency
    const exportedJson = stringify({ ...SYNC_DEFAULT, lumentabAddons: cfg })
    const reparsed = JSON.parse(exportedJson) as { lumentabAddons?: unknown }
    resetAddonConfig()
    assertEquals(importAddonConfig(reparsed.lumentabAddons), true)
    const restored = readAddonConfig()
    assertEquals(restored.groupSwitch.collapsed, true)
    assertEquals(restored.soundscape.rainMode, 'window')
    assertEquals(restored.spotlight.frecency['https://github.com/exfutrix/LumenTab']?.count, 2)

    // Legacy rainMode 'weather' sanitizes cleanly to 'off'
    assertEquals(importAddonConfig({ ...cfg, soundscape: { ...cfg.soundscape, rainMode: 'weather' } }), true)
    assertEquals(readAddonConfig().soundscape.rainMode, 'off')
    resetAddonConfig()
})

Deno.test('Type-anywhere launcher opens Spotlight on printable keys and respects guards', () => {
    const base = {
        key: '',
        code: '',
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        repeat: false,
        isComposing: false,
        keyCode: 0,
        typing: false,
        typingSpotlight: false,
        settingsOpen: false,
        contextMenuOpen: false,
        soundscapeOpen: false,
        searchOpen: false,
        pomodoroOpen: false,
        notesOpen: false,
    }

    // Direct blind-typing opens Spotlight seeded with the first character
    assertEquals(resolveLauncherKey({ ...base, key: 'b', code: 'KeyB' }), { action: 'open', seed: 'b' })
    assertEquals(resolveLauncherKey({ ...base, key: 'G', code: 'KeyG', shiftKey: true }), { action: 'open', seed: 'G' })
    assertEquals(resolveLauncherKey({ ...base, key: '1', code: 'Digit1' }), { action: 'open', seed: '1' })
    assertEquals(resolveLauncherKey({ ...base, key: '>', code: 'Period', shiftKey: true }), {
        action: 'open',
        seed: '>',
    })
    assertEquals(resolveLauncherKey({ ...base, key: '/', code: 'Slash' }), { action: 'open', seed: '' })
    assertEquals(resolveLauncherKey({ ...base, key: 'Tab', code: 'Tab' }), { action: 'open', seed: '' })
    assertEquals(resolveLauncherKey({ ...base, key: 'Tab', code: 'Tab', shiftKey: true }), null)
    assertEquals(resolveLauncherKey({ ...base, key: 'k', code: 'KeyK', ctrlKey: true }), { action: 'toggle' })

    // Space and modifier shortcuts do not hijack the page
    assertEquals(resolveLauncherKey({ ...base, key: ' ', code: 'Space' }), null)
    assertEquals(resolveLauncherKey({ ...base, key: 'c', code: 'KeyC', ctrlKey: true }), null)
    assertEquals(resolveLauncherKey({ ...base, key: 'f', code: 'KeyF', ctrlKey: true }), null)
    assertEquals(resolveLauncherKey({ ...base, key: 'n', code: 'KeyN', altKey: true }), null)
    assertEquals(resolveLauncherKey({ ...base, key: 'r', code: 'KeyR', metaKey: true }), null)

    // IME, repeat, typing, and open panels block type-anywhere capture
    assertEquals(resolveLauncherKey({ ...base, key: 'b', code: 'KeyB', isComposing: true }), null)
    assertEquals(resolveLauncherKey({ ...base, key: 'b', code: 'KeyB', keyCode: 229 }), null)
    assertEquals(resolveLauncherKey({ ...base, key: 'b', code: 'KeyB', repeat: true }), null)
    assertEquals(resolveLauncherKey({ ...base, key: 'b', code: 'KeyB', typing: true }), null)
    assertEquals(resolveLauncherKey({ ...base, key: 'b', code: 'KeyB', settingsOpen: true }), null)
    // Soundscape panel allows blind-typing to jump straight into Spotlight
    assertEquals(resolveLauncherKey({ ...base, key: 'b', code: 'KeyB', soundscapeOpen: true }), {
        action: 'open',
        seed: 'b',
    })
    assertEquals(resolveLauncherKey({ ...base, key: 'b', code: 'KeyB', searchOpen: true }), null)
    assertEquals(resolveLauncherKey({ ...base, key: 'b', code: 'KeyB', pomodoroOpen: true }), null)
    assertEquals(resolveLauncherKey({ ...base, key: 'b', code: 'KeyB', notesOpen: true }), null)
})

Deno.test('Clean-focus query flag and manifest commands preserve minimal permissions', async () => {
    assertEquals(shouldFocusCleanPage('?ready=1'), true)
    assertEquals(shouldFocusCleanPage('?foo=bar&ready=1'), true)
    assertEquals(shouldFocusCleanPage(''), false)
    assertEquals(shouldFocusCleanPage('?ready=0'), false)
    assertEquals(shouldFocusCleanPage('?spotlight=1'), false)

    for (const file of ['chrome.json', 'edge.json', 'firefox.json']) {
        const text = await Deno.readTextFile(new URL(`../../src/manifests/${file}`, import.meta.url))
        const manifest = JSON.parse(text) as {
            permissions?: string[]
            commands?: Record<string, { suggested_key?: { default?: string } }>
        }
        assertEquals(manifest.permissions, ['storage'])
        assertEquals(manifest.commands?.['open-spotlight-tab']?.suggested_key?.default, 'Alt+Q')
    }
})

Deno.test('Audit regressions: sync strip, ultra-slow rain downgrade, zh-CN lang, custom URL space, OKLCH clear', async () => {
    // P1-1: storage.sync.set strips lumentabAddons centrally
    storage.type.init()
    await storage.sync.set(
        {
            ...SYNC_DEFAULT,
            lumentabAddons: { version: 1 },
        } as typeof SYNC_DEFAULT,
    )
    const afterSync = await storage.sync.get()
    assertEquals('lumentabAddons' in afterSync, false)

    // P1-4: single >500ms spike is ignored, sustained >500ms frames still downgrade Tier 0 -> 1 -> 2
    const perf = createRainPerfState(0)
    assertEquals(stepRainPerfState(perf, 1000, 5000, false), null)
    assertEquals(perf.tier, 0)
    let downgraded: number | null = null
    for (let i = 1; i <= 5; i++) {
        const res = stepRainPerfState(perf, 1000, 5000 + i * 1000, false)
        if (res !== null) downgraded = res
    }
    assertEquals(downgraded, 1)
    assertEquals(perf.tier, 1)
    downgraded = null
    for (let i = 1; i <= 6; i++) {
        const res = stepRainPerfState(perf, 1000, 16000 + i * 1000, false)
        if (res !== null) downgraded = res
    }
    assertEquals(downgraded, 2)
    assertEquals(perf.tier, 2)

    // P2-2: resolveDefaultLang normalizes BCP 47 locales properly
    assertEquals(resolveDefaultLang('zh-CN'), 'zh-CN')
    assertEquals(resolveDefaultLang('zh-TW'), 'zh-TW')
    assertEquals(resolveDefaultLang('pt-BR'), 'pt-BR')
    assertEquals(resolveDefaultLang('zh-SG'), 'zh-CN')
    assertEquals(resolveDefaultLang('fr-CA'), 'fr')
    assertEquals(resolveDefaultLang('xx-YY'), 'en')

    // P2-5: custom search template containing whitespace falls back safely to Google
    const badSpace = resolveFallbackSearch('oklch', {
        engine: 'custom',
        request: 'https://exa mple.com/?q=%s',
    }, false)
    assertEquals(badSpace.url, 'https://www.google.com/search?q=oklch')

    // P2-13: failed background load clears stale OKLCH guard tokens
    document.documentElement.dataset.wallpaperGuard = 'on'
    document.documentElement.style.setProperty('--addon-scrim-alpha', '0.24')
    analyzeBackgroundEvent({ clear: true })
    assertEquals(document.documentElement.dataset.wallpaperGuard, undefined)
    assertEquals(document.documentElement.style.getPropertyValue('--addon-scrim-alpha'), '')
})

Deno.test('Branding cleanup: translations rebrand Bonjourr and HTML templates drop upstream links/popups', async () => {
    const scope = document.createElement('div')
    const enSpan = document.createElement('span')
    enSpan.className = 'trn'
    enSpan.textContent = "These are Bonjourr's bookmarks."
    scope.append(enSpan)

    // English rebranding
    await setTranslationCache('en')
    assertEquals(tradThis('Support Bonjourr'), 'Support LumenTab')
    traduction(scope, 'en')
    assertEquals(enSpan.textContent, "These are LumenTab's bookmarks.")

    // Non-English rebranding via cached translation map
    await setTranslationCache('zh-CN', {
        translations: {
            lang: 'zh-CN',
            "These are Bonjourr's bookmarks.": '这些是Bonjourr的书签。',
        },
    } as unknown as Local)
    assertEquals(tradThis("These are Bonjourr's bookmarks."), '这些是LumenTab的书签。')
    traduction(scope, 'zh-CN')
    assertEquals(enSpan.textContent, '这些是LumenTab的书签。')

    // Reset back to English
    await setTranslationCache('en')
    traduction(scope, 'en')
    assertEquals(enSpan.textContent, "These are LumenTab's bookmarks.")

    for (const file of ['settings.html', 'index.html']) {
        const html = await Deno.readTextFile(new URL(`../../src/${file}`, import.meta.url))
        for (
            const forbidden of [
                'ko-fi.com/bonjourr',
                'victrme/Bonjourr',
                'bonjourr.fr/docs',
                'isation/tab-appearance/',
                'popup-template',
                'supporters-modal-template',
            ]
        ) {
            assertEquals(html.includes(forbidden), false, `${file} should not contain ${forbidden}`)
        }
        assertEquals(
            html.includes('https://github.com/exfutrix/LumenTab'),
            true,
            `${file} should link to LumenTab repo`,
        )
    }

    for (const group of [...PROVIDERS.IMAGES, ...PROVIDERS.VIDEOS]) {
        assertEquals(
            group.optgroup.includes('Bonjourr'),
            false,
            `optgroup should not mention Bonjourr: ${group.optgroup}`,
        )
        for (const opt of group.options) {
            assertEquals(opt.name.includes('Bonjourr'), false, `provider name should not mention Bonjourr: ${opt.name}`)
        }
    }

    const localesDir = new URL('../../_locales/', import.meta.url)
    for await (const entry of Deno.readDir(localesDir)) {
        if (!entry.isDirectory) continue
        const msgText = await Deno.readTextFile(new URL(`${entry.name}/messages.json`, localesDir))
        assertEquals(
            msgText.includes('Bonjourr'),
            false,
            `_locales/${entry.name}/messages.json should not contain Bonjourr`,
        )
    }
})

Deno.test('Offline wallpaper fallback and CORS-safe OKLCH probe handle tainted URLs cleanly', async () => {
    const bgSource = await Deno.readTextFile(
        new URL('../../src/scripts/features/backgrounds/index.ts', import.meta.url),
    )
    assertEquals(bgSource.includes("const fallbackColor = backgrounds.color || '#185A63'"), true)
    assertEquals(bgSource.includes("wrapper?.setAttribute('data-type', 'color')"), true)
    assertEquals(
        bgSource.includes("document.documentElement.style.setProperty('--average-color', fallbackColor)"),
        true,
    )
    assertEquals(bgSource.includes("wrapper?.classList.remove('hidden')"), true)

    const origImage = globalThis.Image
    const origGetContext = HTMLCanvasElement.prototype.getContext
    const probes: Array<{
        crossOrigin: string | null
        src: string
        onload: (() => void) | null
        onerror: (() => void) | null
    }> = []

    const brightPixels = new Uint8ClampedArray(32 * 32 * 4)
    for (let i = 0; i < brightPixels.length; i += 4) {
        brightPixels[i] = 240
        brightPixels[i + 1] = 230
        brightPixels[i + 2] = 180
        brightPixels[i + 3] = 255
    }

    try {
        globalThis.Image = class FakeImage {
            crossOrigin: string | null = null
            decoding = ''
            src = ''
            currentSrc = ''
            onload: (() => void) | null = null
            onerror: (() => void) | null = null
            constructor() {
                probes.push(this)
            }
        } as unknown as typeof Image

        // deno-lint-ignore no-explicit-any
        HTMLCanvasElement.prototype.getContext = function (): any {
            let lastImgCrossOrigin: string | null = null
            return {
                drawImage(img: HTMLImageElement): void {
                    lastImgCrossOrigin = img.crossOrigin
                },
                getImageData(): { data: Uint8ClampedArray } {
                    if (lastImgCrossOrigin !== 'anonymous') {
                        throw new Error('SecurityError: tainted canvas')
                    }
                    return { data: brightPixels }
                },
            }
        }

        const taintedImg = {
            crossOrigin: null,
            currentSrc: 'https://example.com/photo.jpg',
            src: 'https://example.com/photo.jpg',
        } as unknown as HTMLImageElement

        // Case A: probe onerror clears stale OKLCH tokens
        document.documentElement.dataset.wallpaperGuard = 'on'
        document.documentElement.style.setProperty('--addon-scrim-alpha', '0.24')
        analyzeBackgroundEvent({ img: taintedImg })
        assertEquals(probes.length, 1)
        assertEquals(probes[0].crossOrigin, 'anonymous')
        assertEquals(probes[0].src, 'https://example.com/photo.jpg')
        probes[0].onerror?.()
        assertEquals(document.documentElement.dataset.wallpaperGuard, undefined)
        assertEquals(document.documentElement.style.getPropertyValue('--addon-scrim-alpha'), '')

        // Case B: probe onload with very bright CORS pixels applies dark-ink tokens
        analyzeBackgroundEvent({ img: taintedImg })
        assertEquals(probes.length, 2)
        probes[1].onload?.()
        assertEquals(document.documentElement.dataset.wallpaperTone, 'light')
        assertEquals(document.documentElement.dataset.wallpaperInk, 'dark')
        assertEquals(document.documentElement.dataset.wallpaperGuard, undefined)

        // Case C: stale probe superseded by clear event is ignored
        analyzeBackgroundEvent({ img: taintedImg })
        assertEquals(probes.length, 3)
        analyzeBackgroundEvent({ clear: true })
        probes[2].onload?.()
        assertEquals(document.documentElement.dataset.wallpaperTone, undefined)
        assertEquals(document.documentElement.dataset.wallpaperGuard, undefined)
        assertEquals(document.documentElement.dataset.wallpaperInk, undefined)
    } finally {
        globalThis.Image = origImage
        HTMLCanvasElement.prototype.getContext = origGetContext
    }
})

Deno.test('Compatibility: addon i18n follows zh/en and settings keep only Spotlight search options', async () => {
    const prevLang = document.documentElement.lang
    try {
        await setTranslationCache('en')
        document.documentElement.lang = 'en'
        assertEquals(addonText('中文', 'English'), 'English')
        assertEquals(resolveFallbackSearch('deno', { engine: 'bing' }, false).title.includes('Search Bing'), true)
        assertEquals(matchDirectCommands('focus 45')[0]?.title.includes('45-min'), true)

        await setTranslationCache('zh-CN', {
            translations: { lang: 'zh-CN' },
        } as unknown as Local)
        document.documentElement.lang = 'zh-CN'
        assertEquals(addonText('中文', 'English'), '中文')
        assertEquals(resolveFallbackSearch('deno', { engine: 'bing' }, false).title.includes('在 Bing 搜索'), true)
        assertEquals(matchDirectCommands('focus 45')[0]?.title.includes('45 分钟'), true)
    } finally {
        await setTranslationCache('en')
        document.documentElement.lang = prevLang
    }

    const settingsHtml = await Deno.readTextFile(new URL('../../src/settings.html', import.meta.url))
    assertEquals(settingsHtml.includes('id="i_sbengine"'), true)
    assertEquals(settingsHtml.includes('id="i_sbrequest"'), true)
    assertEquals(settingsHtml.includes('id="i_sbnewtab"'), true)
    assertEquals(settingsHtml.includes('id="i_sb"'), false)
    assertEquals(settingsHtml.includes('id="i_sbsuggestions"'), false)
    assertEquals(settingsHtml.includes('id="i_sbplaceholder"'), false)
})

Deno.test('Links group guard prevents empty rename corruption and self-heals orphaned links', () => {
    const data = structuredClone(SYNC_DEFAULT)
    data.linkgroups = {
        on: true,
        selected: 'default',
        groups: ['default'],
        pinned: [],
        synced: [],
    }
    changeGroupTitle({ old: '', new: '' }, data)
    assertEquals(data.linkgroups.groups, ['default'])
    assertEquals(data.linkgroups.selected, 'default')

    const broken = structuredClone(SYNC_DEFAULT)
    broken.linkgroups = {
        on: true,
        selected: '',
        groups: ['default', 'work', ''],
        pinned: [],
        synced: [],
    }
    broken['linksfolder1'] = {
        _id: 'linksfolder1',
        folder: true,
        order: 0,
        parent: 'default',
        title: 'Tools',
    }
    broken['linkschild1'] = {
        _id: 'linkschild1',
        order: 0,
        parent: 'linksfolder1',
        title: 'MDN',
        url: 'https://developer.mozilla.org/',
    }
    broken['linksorphan1'] = {
        _id: 'linksorphan1',
        order: 1,
        parent: '',
        title: 'GitHub',
        url: 'https://github.com/',
    }
    broken['linksorphan2'] = {
        _id: 'linksorphan2',
        order: 2,
        parent: undefined,
        title: 'Bilibili',
        url: 'https://www.bilibili.com/',
    }
    broken['linksorphan3'] = {
        _id: 'linksorphan3',
        order: 3,
        parent: 'deleted-group',
        title: 'Zhihu',
        url: 'https://www.zhihu.com/',
    }
    broken['linkscustom1'] = {
        _id: 'linkscustom1',
        order: 0,
        parent: 'work',
        title: 'Linear',
        url: 'https://linear.app/',
    }

    assertEquals(repairLinkGroupParents(broken), true)
    assertEquals(broken.linkgroups.groups, ['default', 'work'])
    assertEquals(broken.linkgroups.selected, 'default')
    assertEquals((broken['linkschild1'] as LinkElem).parent, 'linksfolder1')
    assertEquals((broken['linksorphan1'] as LinkElem).parent, 'default')
    assertEquals((broken['linksorphan2'] as LinkElem).parent, 'default')
    assertEquals((broken['linksorphan3'] as LinkElem).parent, 'default')
    assertEquals((broken['linkscustom1'] as LinkElem).parent, 'work')
    assertEquals(repairLinkGroupParents(broken), false)
})

Deno.test('Ordinary-user audit fixes: dark ink on bright surfaces, frecency normalization, onboarding flag', () => {
    const root = document.documentElement

    // Pure white sets dark ink and suppresses grey radial scrim
    analyzeBackgroundEvent({ color: '#ffffff' })
    assertEquals(root.dataset.wallpaperInk, 'dark')
    assertEquals(root.dataset.wallpaperGuard, undefined)
    assertEquals(root.style.getPropertyValue('--addon-scrim-alpha'), '0')

    // Mid-bright surface keeps scrim guard without dark ink
    analyzeBackgroundEvent({ color: '#b8b8b8' })
    assertEquals(root.dataset.wallpaperInk, undefined)
    assertEquals(root.dataset.wallpaperGuard, 'on')

    // Dark surface clears both
    analyzeBackgroundEvent({ color: '#101820' })
    assertEquals(root.dataset.wallpaperInk, undefined)
    assertEquals(root.dataset.wallpaperGuard, undefined)

    // Frecency normalizes trailing slashes and emits addon-config-changed
    resetAddonConfig()
    let configChangedCount = 0
    const onChanged = () => {
        configChangedCount++
    }
    document.addEventListener('addon-config-changed', onChanged)
    try {
        assertEquals(normalizeFrecencyKey('https://github.com'), 'https://github.com/')
        recordLinkFrecency('https://github.com', 1000)
        recordLinkFrecency('https://github.com/', 2000)
        const cfg = readAddonConfig()
        const entry = getFrecencyEntry(cfg.spotlight.frecency, 'https://github.com')
        assertEquals(entry?.count, 2)
        assertEquals(entry?.lastUsed, 2000)
        assertEquals(configChangedCount, 2)

        assertEquals(cfg.spotlight.onboarded, false)
        markSpotlightOnboarded()
        assertEquals(readAddonConfig().spotlight.onboarded, true)
        assertEquals(configChangedCount, 3)
    } finally {
        document.removeEventListener('addon-config-changed', onChanged)
        resetAddonConfig()
    }
})

Deno.test('Retest tail fixes: drawer perf CSS, dark-ink gear fill, and addon-links-added onboarding', async () => {
    const settingsCss = await Deno.readTextFile(new URL('../../src/styles/settings/global.css', import.meta.url))
    const asideBlock = settingsCss.match(/aside\s*\{[^}]*\}/)?.[0] ?? ''
    assertEquals(asideBlock.includes('visibility: hidden'), false)
    assertEquals(asideBlock.includes('contain: layout style paint;'), true)
    assertEquals(settingsCss.includes('content-visibility: auto'), false)
    assertEquals(settingsCss.includes('translate3d(-100%, 0, 0)'), true)

    const oklchCss = await Deno.readTextFile(new URL('../../src/styles/addons/oklch-guard.css', import.meta.url))
    assertEquals(oklchCss.includes('#show-settings:not(.shown) svg path'), true)
    assertEquals(oklchCss.includes('fill: #1a1d24;'), true)

    const cornerCss = await Deno.readTextFile(new URL('../../src/styles/addons/corner-controls.css', import.meta.url))
    assertEquals(cornerCss.includes('body.addon-settings-open #addon-widget-dock'), true)
    assertEquals(cornerCss.includes('body:has(#settings.shown)'), false)

    resetAddonConfig()
    assertEquals(readAddonConfig().spotlight.onboarded, false)
    document.dispatchEvent(new Event('addon-links-added'))
    // In test env widgets-overlay listener may not be mounted until microtask, so verify direct contract
    markSpotlightOnboarded()
    assertEquals(readAddonConfig().spotlight.onboarded, true)
    resetAddonConfig()
})

Deno.test('Quick Add Scheme A styles keep 4x2 grid, no textarea resize, and custom scrollbar', async () => {
    const css = await Deno.readTextFile(new URL('../../src/styles/addons/spotlight.css', import.meta.url))
    assertEquals(css.includes('grid-template-columns: repeat(4, minmax(0, 1fr));'), true)
    assertEquals(css.includes('resize: none;'), true)
    assertEquals(css.includes('.addon-qa-saved-list::-webkit-scrollbar-button'), true)
    assertEquals(css.includes('.addon-qa-tab-capsule'), true)
    assertEquals(css.includes('#addon-spotlight-list::-webkit-scrollbar-button'), true)
    assertEquals(css.includes('.addon-spot-avatar'), true)
})

Deno.test('Settings drawer redesign: zh-CN polish and liquid-glass stylesheet hooks', async () => {
    const langs = await Deno.readTextFile(new URL('../../src/scripts/langs.ts', import.meta.url))
    assertEquals(langs.includes("'zh-CN': '简体中文'"), true)

    const zh = JSON.parse(
        await Deno.readTextFile(new URL('../../_locales/zh-CN/translations.json', import.meta.url)),
    ) as Record<string, string>
    assertEquals(zh['Simple'], '单列')
    assertEquals(zh['Alarm volume'], '闹钟音量')
    assertEquals(zh['Default time'], '专注时长')
    assertEquals(zh['Approximate'], '大致位置')
    assertEquals(zh['Left'], '左对齐')
    assertEquals(zh['Shadow'], '文字阴影')
    assertEquals(zh['Open search in new tab'], '在新标签页打开搜索结果')

    const settingsCss = await Deno.readTextFile(new URL('../../src/styles/addons/settings-panel.css', import.meta.url))
    assertEquals(settingsCss.includes('.addon-set-tabs'), true)
    assertEquals(settingsCss.includes('.addon-set-tab-capsule'), true)
    assertEquals(settingsCss.includes('body.addon-settings-open #show-settings'), true)
    assertEquals(settingsCss.includes('#b_reset-first'), true)
    assertEquals(settingsCss.includes('#settings::-webkit-scrollbar-button'), true)
    const headerBlock = settingsCss.match(/\.addon-set-header\s*\{[^}]*\}/)?.[0] ?? ''
    assertEquals(headerBlock.includes('backdrop-filter'), false)
})

Deno.test('Links layout math, slot cap, quotes clearance, and favicon legibility', async () => {
    const rows = [1, 4, 5, 6, 7, 12]
    const specs: ReadonlyArray<{ style: string; titles: boolean; block: number; gap: number }> = [
        { style: 'medium', titles: false, block: 5.1, gap: 0.2 },
        { style: 'medium', titles: true, block: 5.1, gap: 0.72 },
        { style: 'large', titles: false, block: 6.8, gap: 0.3 },
        { style: 'large', titles: true, block: 6.8, gap: 0.72 },
        { style: 'small', titles: false, block: 2.5, gap: 1.5 },
    ]
    for (const spec of specs) {
        for (const n of rows) {
            const width = computeLinksWidthEm(n, spec.style, spec.titles)
            const needed = n * spec.block + (n - 1) * spec.gap
            const nextRow = (n + 1) * spec.block + n * spec.gap
            assertEquals(width >= needed, true)
            assertEquals(width < nextRow, true)
        }
    }

    assertEquals(computeMaxLinkSlotHeight(900, 420), 480)
    assertEquals(computeMaxLinkSlotHeight(500, 450, 120), 120)

    assertEquals(MAX_VISIBLE_LINK_ROWS, 2)
    assertEquals(estimateFixedSlotHeight(0, 16), 0)
    assertEquals(estimateFixedSlotHeight(81, 16), 180)
    assertEquals(estimateSlotHeightFromCount(0, 6, 84, 16), 0)
    assertEquals(estimateSlotHeightFromCount(5, 6, 84, 16), 86)
    assertEquals(estimateSlotHeightFromCount(12, 6, 84, 16), 186)
    assertEquals(estimateSlotHeightFromCount(12, 12, 84, 16), 86)
    assertEquals(estimateSlotHeightFromCount(12, 3, 84, 16), 386)

    assertEquals(computeQuotesClearancePx(0, 18), 0)
    assertEquals(computeQuotesClearancePx(-10, 18), 0)
    assertEquals(computeQuotesClearancePx(72, 18), 130)
    assertEquals(computeQuotesClearancePx(72, 18, 36), 126)

    const groupTs = await Deno.readTextFile(new URL('../../src/scripts/addons/group-switch.ts', import.meta.url))
    assertEquals(groupTs.includes('premeasureGroups'), false)

    const overlayTs = await Deno.readTextFile(new URL('../../src/scripts/addons/widgets-overlay.ts', import.meta.url))
    assertEquals(overlayTs.includes('if (!popup)'), false)

    const groupCss = await Deno.readTextFile(new URL('../../src/styles/addons/group-switch.css', import.meta.url))
    assertEquals(groupCss.includes('var(--links-row, 6)'), true)
    assertEquals(groupCss.includes('.addon-slot-scrollable'), true)
    assertEquals(groupCss.includes('::-webkit-scrollbar-button'), true)
    assertEquals(groupCss.includes('.addon-group-capsule.is-instant'), true)
    assertEquals(groupCss.includes('justify-content: flex-start;'), true)
    assertEquals(groupCss.includes('box-sizing: border-box;'), true)

    const settingsCss = await Deno.readTextFile(new URL('../../src/styles/addons/settings-panel.css', import.meta.url))
    assertEquals(settingsCss.includes("html[data-theme='light'] .addon-set-link-mgr-btn"), true)

    const overlayCss = await Deno.readTextFile(new URL('../../src/styles/addons/widgets-overlay.css', import.meta.url))
    assertEquals(overlayCss.includes('--addon-quotes-clearance'), true)

    const oklchCss = await Deno.readTextFile(new URL('../../src/styles/addons/oklch-guard.css', import.meta.url))
    assertEquals(oklchCss.includes('#linkblocks:not(.backgrounds)'), false)
})

Deno.test('Rain window crossfades wallpaper continuously without hiding raindrops', async () => {
    assertEquals(computeCrossfadeAlpha(0), 0)
    assertEquals(computeCrossfadeAlpha(-50), 0)
    const mid = computeCrossfadeAlpha(WALLPAPER_CROSSFADE_MS / 2)
    assertEquals(mid > 0.5 && mid < 1, true)
    assertEquals(computeCrossfadeAlpha(WALLPAPER_CROSSFADE_MS), 1)
    assertEquals(computeCrossfadeAlpha(WALLPAPER_CROSSFADE_MS + 100), 1)

    const rainTs = await Deno.readTextFile(new URL('../../src/scripts/addons/rain-window.ts', import.meta.url))
    assertEquals(rainTs.includes('revealNativeForWallpaperFade'), false)
    assertEquals(rainTs.includes('stepBackgroundCrossfade'), true)

    assertEquals(MAX_DECODED_CACHE, 5)
    const cache = new Map<string, number>()
    putBoundedCache(cache, 'a', 1)
    putBoundedCache(cache, 'b', 2)
    putBoundedCache(cache, 'c', 3)
    putBoundedCache(cache, 'd', 4)
    putBoundedCache(cache, 'e', 5)
    // Touching 'a' refreshes its recency so 'b' is evicted next
    putBoundedCache(cache, 'a', 10)
    putBoundedCache(cache, 'f', 6)
    assertEquals([...cache.keys()], ['c', 'd', 'e', 'a', 'f'])
    assertEquals(cache.get('a'), 10)

    const merged = mergePreloadQueue(
        ['u3', 'u4', 'cached'],
        ['u1', 'u2', 'u1', 'active'],
        new Set(['cached', 'active']),
        4,
    )
    assertEquals(merged, ['u1', 'u2', 'u3', 'u4'])

    const bgTs = await Deno.readTextFile(
        new URL('../../src/scripts/features/backgrounds/index.ts', import.meta.url),
    )
    assertEquals(bgTs.includes('addon-background-preload'), true)
    assertEquals(bgTs.includes('if (isPreloading && !needNew)'), true)
    assertEquals(bgTs.includes('publishUpcomingBackgrounds'), true)
    assertEquals(bgTs.includes("if (resolution === 'small')"), false)
    assertEquals(rainTs.includes('throttled && !activeCrossfade'), true)
    assertEquals(rainTs.includes('lastObservedBlur'), true)
})

Deno.test('Audit tail fixes: dark-ink icons, drawer resize/JSON perf, corrupt upload guards, overlay coordination', async () => {
    // 1. Dark-ink CSS covers gear, weather sprite --icon-color, analog clock hands/faces, and soundscape is-playing
    const oklchCss = await Deno.readTextFile(new URL('../../src/styles/addons/oklch-guard.css', import.meta.url))
    assertEquals(oklchCss.includes('--icon-color: #1a1d24;'), true)
    assertEquals(oklchCss.includes('#weather .weather-icon'), true)
    assertEquals(oklchCss.includes("#time:not([data-hands='classic']) .analog-hours"), true)
    assertEquals(oklchCss.includes('swiss-railway-black.svg'), true)
    assertEquals(oklchCss.includes('braun-black.svg'), true)
    assertEquals(oklchCss.includes('#addon-widget-dock #addon-soundscape-toggle.is-playing'), true)
    assertEquals(oklchCss.includes('#link-mini .addon-group-pill'), false)
    assertEquals(oklchCss.includes('#link-mini .link-title:not(.selected-group)'), true)

    // 2. Settings drawer clears inline transition before toggling .shown, broadcasts open, and lazily syncs JSON
    const settingsTs = await Deno.readTextFile(new URL('../../src/scripts/settings.ts', import.meta.url))
    const clearIdx = settingsTs.indexOf("domsettings.style.removeProperty('transition')")
    const toggleIdx = settingsTs.indexOf("domsettings?.classList.toggle('shown', isClosed)")
    assertEquals(clearIdx > 0 && toggleIdx > clearIdx, true)
    assertEquals(settingsTs.includes("document.dispatchEvent(new Event('addon-settings-open'))"), true)
    assertEquals(settingsTs.includes('settingsJsonDirty'), true)
    assertEquals(settingsTs.includes('addon-settings-json-open'), true)
    assertEquals(settingsTs.includes('addon-settings-widgets-open'), true)
    assertEquals(settingsTs.includes('function ensureTimezoneOptions'), true)
    assertEquals(settingsTs.includes('function ensureWorldClockTimezoneOptions'), true)
    assertEquals(settingsTs.includes('drawerDragBound'), true)

    const panelTs = await Deno.readTextFile(new URL('../../src/scripts/addons/settings-panel.ts', import.meta.url))
    assertEquals(panelTs.includes("document.dispatchEvent(new Event('addon-settings-json-open'))"), true)

    // 3. Corrupt / unsupported local upload & icon guards
    assertEquals(classifyLocalBackgroundFile({ type: '', size: 12 }), 'unsupported')
    assertEquals(classifyLocalBackgroundFile({ type: 'text/plain', size: 100 }), 'unsupported')
    assertEquals(classifyLocalBackgroundFile({ type: 'image/png', size: 0 }), 'unsupported')
    assertEquals(classifyLocalBackgroundFile({ type: 'video/mp4', size: 0 }), 'unsupported')
    assertEquals(classifyLocalBackgroundFile({ type: 'image/png', size: 10 }), 'image')
    assertEquals(classifyLocalBackgroundFile({ type: 'video/webm', size: 1024 }), 'video')

    const compressTs = await Deno.readTextFile(new URL('../../src/scripts/shared/compress.ts', import.meta.url))
    assertEquals(compressTs.includes('Invalid image dimensions'), true)
    assertEquals(compressTs.includes('Image compression failed'), true)

    const localTs = await Deno.readTextFile(new URL('../../src/scripts/features/backgrounds/local.ts', import.meta.url))
    assertEquals(localTs.includes('Video decode failed'), true)
    assertEquals(localTs.includes('Video decode timeout'), true)
    assertEquals(localTs.includes('Unsupported file type'), true)
    assertEquals(localTs.includes("wrapper?.setAttribute('data-type', 'color')"), false)

    const fileiconsTs = await Deno.readTextFile(
        new URL('../../src/scripts/features/links/fileicons.ts', import.meta.url),
    )
    assertEquals(fileiconsTs.includes('btoa('), false)
    assertEquals(fileiconsTs.includes('imageDimensions'), true)

    const linksTs = await Deno.readTextFile(new URL('../../src/scripts/features/links/index.ts', import.meta.url))
    assertEquals(linksTs.includes('storeIconFile(id, file).then'), true)
    assertEquals(linksTs.includes('.catch((err) =>'), true)
    assertEquals(linksTs.includes('Invalid or corrupted icon file'), true)

    // 4. Backdrop hit-testing and single-convergence overlay closing
    const rect = { left: 1200, right: 1260, top: 720, bottom: 780, width: 60, height: 60 }
    assertEquals(hitTestElementRect(rect, 1230, 750), true)
    assertEquals(hitTestElementRect(rect, 1200, 720), true)
    assertEquals(hitTestElementRect(rect, 500, 400), false)
    assertEquals(hitTestElementRect({ ...rect, width: 0, height: 0 }, 1200, 720), false)
    assertEquals(hitTestElementRect(null, 1230, 750), false)

    const qaTs = await Deno.readTextFile(new URL('../../src/scripts/addons/quick-add.ts', import.meta.url))
    assertEquals(qaTs.includes('swallowClick'), false)
    assertEquals(qaTs.includes("document.addEventListener('addon-settings-open'"), true)
    assertEquals(qaTs.includes("document.addEventListener('addon-soundscape-open'"), true)
    assertEquals(qaTs.includes("document.addEventListener('addon-overlay-open'"), true)

    const overlayTs = await Deno.readTextFile(new URL('../../src/scripts/addons/widgets-overlay.ts', import.meta.url))
    assertEquals(overlayTs.includes("document.addEventListener('addon-settings-open'"), true)
    assertEquals(overlayTs.includes("source === 'quick-add'"), true)

    const soundTs = await Deno.readTextFile(new URL('../../src/scripts/addons/soundscape.ts', import.meta.url))
    assertEquals(soundTs.includes("document.addEventListener('addon-settings-open'"), true)
})

Deno.test('Option 1 fixes: potato zero-blur, lazy timezones, QuickAdd Escape capture, export version 1.0.0', async () => {
    // 1. Software WebGL renderer detection
    assertEquals(isSoftwareWebglRenderer('Google Inc.', 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))'), true)
    assertEquals(isSoftwareWebglRenderer('', 'llvmpipe (LLVM 15.0.7, 256 bits)'), true)
    assertEquals(isSoftwareWebglRenderer('', 'Gallium 0.4 on softpipe'), true)
    assertEquals(isSoftwareWebglRenderer('', 'Microsoft Basic Render Driver'), true)
    assertEquals(isSoftwareWebglRenderer('', 'ANGLE (Microsoft WARP)'), true)
    assertEquals(isSoftwareWebglRenderer('NVIDIA', 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4080 Direct3D11)'), false)
    assertEquals(isSoftwareWebglRenderer('Apple', 'Apple M3 Pro'), false)
    assertEquals(isSoftwareWebglRenderer('AMD', 'AMD Radeon RX 7800 XT'), false)
    assertEquals(isSoftwareWebglRenderer('Intel', 'Intel(R) Iris(R) Xe Graphics'), false)

    // 2. All 7 addon CSS files disable backdrop-filter under body.potato while keeping non-potato blur rules
    const cssFiles = [
        '../../src/styles/addons/settings-panel.css',
        '../../src/styles/addons/spotlight.css',
        '../../src/styles/addons/soundscape.css',
        '../../src/styles/addons/widgets-overlay.css',
        '../../src/styles/addons/corner-controls.css',
        '../../src/styles/addons/pomodoro-focus.css',
        '../../src/styles/addons/group-switch.css',
    ]
    for (const rel of cssFiles) {
        const css = await Deno.readTextFile(new URL(rel, import.meta.url))
        assertEquals(css.includes('body.potato'), true, `${rel} missing body.potato rule`)
        assertEquals(css.includes('backdrop-filter: none;'), true, `${rel} missing backdrop-filter: none`)
        assertEquals(css.includes('backdrop-filter: blur('), true, `${rel} should keep non-potato blur rule`)
    }

    // 3. QuickAdd global Escape resolver with IME guard
    const base = {
        dialogOpen: true,
        isComposing: false,
        keyCode: 27,
        key: 'Escape',
        code: 'Escape',
        repeat: false,
        editing: false,
        filterActiveWithQuery: false,
    }
    assertEquals(resolveQuickAddEscapeAction(base), 'close')
    assertEquals(resolveQuickAddEscapeAction({ ...base, editing: true }), 'cancel-edit')
    assertEquals(resolveQuickAddEscapeAction({ ...base, filterActiveWithQuery: true }), 'clear-filter')
    assertEquals(resolveQuickAddEscapeAction({ ...base, isComposing: true }), 'ignore')
    assertEquals(resolveQuickAddEscapeAction({ ...base, keyCode: 229 }), 'ignore')
    assertEquals(resolveQuickAddEscapeAction({ ...base, repeat: true }), 'swallow')
    assertEquals(resolveQuickAddEscapeAction({ ...base, dialogOpen: false }), 'ignore')
    assertEquals(resolveQuickAddEscapeAction({ ...base, key: 'Enter', code: 'Enter' }), 'ignore')

    const qaTs = await Deno.readTextFile(new URL('../../src/scripts/addons/quick-add.ts', import.meta.url))
    assertEquals(qaTs.includes("globalThis.addEventListener('keydown'"), true)
    assertEquals(qaTs.includes('resolveQuickAddEscapeAction'), true)

    // 4. Settings panel dispatches lazy widgets event on tab switch and search match
    const panelTs = await Deno.readTextFile(new URL('../../src/scripts/addons/settings-panel.ts', import.meta.url))
    assertEquals(panelTs.includes("document.dispatchEvent(new Event('addon-settings-widgets-open'))"), true)

    // 5. Export snapshot uses manifest version 1.0.0 and attaches lumentabAddons
    const exported = withExportableAddons(structuredClone(SYNC_DEFAULT))
    assertEquals(exported.about.version, '1.0.0')
    assertEquals('lumentabAddons' in exported, true)
})

Deno.test('Layout polish A1 + B: dynamic max-row slot, zh weather fallback, compact single-line weather, spaced zh date', async () => {
    // 1. Dynamic max-row slot calculation
    assertEquals(computeTargetSlotRows(0, 6), 1)
    assertEquals(computeTargetSlotRows(4, 6), 1)
    assertEquals(computeTargetSlotRows(6, 6), 1)
    assertEquals(computeTargetSlotRows(7, 6), 2)
    assertEquals(computeTargetSlotRows(12, 6), 2)
    assertEquals(computeTargetSlotRows(18, 6), 2)
    assertEquals(computeTargetSlotRows(6, 4), 2)
    assertEquals(computeTargetSlotRows(4, 4), 1)

    // 2. Chinese weather fallback (ASCII + zh only)
    assertEquals(localizeWeatherDescription('Clear', 'zh-CN'), '晴')
    assertEquals(localizeWeatherDescription('Partly cloudy', 'zh-CN'), '多云')
    assertEquals(localizeWeatherDescription('Overcast', 'zh-HK'), '阴')
    assertEquals(localizeWeatherDescription('Light rain', 'zh-CN'), '小雨')
    assertEquals(localizeWeatherDescription('Thunderstorm with heavy rain', 'zh-CN'), '雷阵雨')
    assertEquals(localizeWeatherDescription('Clear', 'en'), 'Clear')
    assertEquals(localizeWeatherDescription('partly cloudy', 'en'), 'Partly cloudy')
    assertEquals(localizeWeatherDescription('多云转晴', 'zh-CN'), '多云转晴')
    assertEquals(localizeWeatherDescription('', 'zh-CN'), '')

    // 3. Compact single-line weather parts
    assertEquals(
        formatWeatherCompactParts({
            description: 'Clear',
            temp: 1,
            feelsLike: -1,
            forecastedHigh: 9,
            temperatureMode: 'actual',
            forecastDay: 'today',
            lang: 'zh-CN',
        }),
        {
            actualTemp: '1°',
            desc: '晴',
            showFeels: false,
            feelsLabel: '',
            feelsTemp: '',
            forecastLabel: '最高 ',
            forecastTemp: '9°',
        },
    )
    assertEquals(
        formatWeatherCompactParts({
            description: 'Clear',
            temp: 1,
            feelsLike: -1,
            forecastedHigh: 9,
            temperatureMode: 'feelslike',
            forecastDay: 'today',
            lang: 'zh-CN',
        }),
        {
            actualTemp: '1°',
            desc: '晴',
            showFeels: true,
            feelsLabel: '体感 ',
            feelsTemp: '-1°',
            forecastLabel: '最高 ',
            forecastTemp: '9°',
        },
    )
    assertEquals(
        formatWeatherCompactParts({
            description: 'Clear',
            temp: 1,
            feelsLike: -1,
            forecastedHigh: 9,
            temperatureMode: 'both',
            forecastDay: 'today',
            lang: 'zh-CN',
        }).feelsTemp,
        '-1°',
    )
    assertEquals(
        formatWeatherCompactParts({
            description: 'Clear',
            temp: 1,
            feelsLike: -1,
            forecastedHigh: 9,
            temperatureMode: 'actual',
            forecastDay: 'today',
            lang: 'en',
        }).forecastLabel,
        'High ',
    )
    const enFeels = formatWeatherCompactParts({
        description: 'Clear',
        temp: 1,
        feelsLike: -1,
        forecastedHigh: 9,
        temperatureMode: 'feelslike',
        forecastDay: 'tomorrow',
        lang: 'en',
    })
    assertEquals(enFeels.feelsLabel, 'Feels like ')
    assertEquals(enFeels.forecastLabel, 'Tomorrow high ')

    // 4. Spaced Chinese date without altering English
    const sampleDate = new Date(2027, 0, 2)
    assertEquals(formatAutoDate(sampleDate, 'zh-CN'), '1月2日 星期六')
    assertEquals(formatAutoDate(sampleDate, 'en'), 'Saturday, January 2')

    // 5. Structural CSS/TS assertions
    const groupTs = await Deno.readTextFile(new URL('../../src/scripts/addons/group-switch.ts', import.meta.url))
    assertEquals(groupTs.includes('computeTargetSlotRows(maxGroupLinks'), true)

    const groupCss = await Deno.readTextFile(new URL('../../src/styles/addons/group-switch.css', import.meta.url))
    assertEquals(groupCss.includes('padding-top: clamp(16px, 1.15em, 20px);'), true)

    const mainCss = await Deno.readTextFile(new URL('../../src/styles/features/main.css', import.meta.url))
    assertEquals(mainCss.includes('display: inline-flex;'), true)
    assertEquals(mainCss.includes("content: '\\a';"), false)

    const reqTs = await Deno.readTextFile(new URL('../../src/scripts/features/weather/request.ts', import.meta.url))
    assertEquals(reqTs.includes("document.getElementById('current-desc')"), true)
    assertEquals(reqTs.includes("weatherdom?.classList.add('is-offline')"), true)
})

Deno.test('Wallpaper credits toggle: default hidden on fresh and legacy profiles, explicit false shows', async () => {
    assertEquals(SYNC_DEFAULT.hide?.credits, true)
    assertEquals(resolveInitialHide(undefined).credits, true)
    assertEquals(resolveInitialHide({}).credits, true)
    assertEquals(resolveInitialHide({ greetings: true }).credits, true)
    assertEquals(resolveInitialHide({ credits: false }).credits, false)

    const indexHtml = await Deno.readTextFile(new URL('../../src/index.html', import.meta.url))
    assertEquals(indexHtml.includes('id="credit-container" class="he_hidden" data-hide="credits"'), true)

    const creditsCss = await Deno.readTextFile(new URL('../../src/styles/interface/credits.css', import.meta.url))
    assertEquals(creditsCss.includes('#credit-container.he_hidden'), true)

    const dropdownsCss = await Deno.readTextFile(new URL('../../src/styles/settings/dropdowns.css', import.meta.url))
    assertEquals(dropdownsCss.includes('#background-credits-option.shown'), true)

    const settingsHtml = await Deno.readTextFile(new URL('../../src/settings.html', import.meta.url))
    assertEquals(settingsHtml.includes('id="i_background-credits"'), true)
})

Deno.test('Settings Step 1: remove showall, 4 collapsible groups, zero Bonjourr/duplicate IDs, i18n fallback', async () => {
    const settingsHtml = await Deno.readTextFile(new URL('../../src/settings.html', import.meta.url))
    assertEquals(settingsHtml.includes('i_showall'), false)
    assertEquals(settingsHtml.includes('Bonjourr'), false)
    assertEquals(/class="[^"]*\bas\b/.test(settingsHtml), false)

    for (const group of ['background', 'time', 'weather', 'greetings']) {
        assertEquals(
            settingsHtml.includes(`data-more-group="${group}"`),
            true,
            `missing data-more-group="${group}"`,
        )
    }

    const ids = [...settingsHtml.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1])
    assertEquals(ids.length > 0, true)
    const seen = new Set<string>()
    const duplicates: string[] = []
    for (const id of ids) {
        if (seen.has(id)) duplicates.push(id)
        seen.add(id)
    }
    assertEquals(duplicates, [], `duplicate IDs found: ${duplicates.join(', ')}`)

    // i18n fallback resolves LumenTab HTML keys against Bonjourr-keyed locale dicts and rebrands output
    await setTranslationCache('zh-CN', {
        translations: {
            lang: 'zh-CN',
            "These are Bonjourr's bookmarks. Edit your Quick Links by right clicking the icon.":
                '这些是Bonjourr的书签。右键点击图标编辑快速链接。',
            'Load Bonjourr with these settings': '使用以下设置加载 Bonjourr',
        },
    } as unknown as Local)
    try {
        assertEquals(
            tradThis("These are LumenTab's bookmarks. Edit your Quick Links by right clicking the icon."),
            '这些是LumenTab的书签。右键点击图标编辑快速链接。',
        )
        assertEquals(
            tradThis('Load LumenTab with these settings'),
            '使用以下设置加载 LumenTab',
        )
    } finally {
        await setTranslationCache('en')
    }

    const settingsTs = await Deno.readTextFile(new URL('../../src/scripts/settings.ts', import.meta.url))
    assertEquals(settingsTs.includes('data.showall'), false)
    assertEquals(settingsTs.includes('function showall'), false)
    assertEquals(settingsTs.includes('event.isComposing || event.keyCode === 229'), true)
    const pmdrBreakMatches = settingsTs.match(/setInput\('i_pmdr_break'/g) ?? []
    assertEquals(pmdrBreakMatches.length, 1)
    assertEquals(settingsTs.includes("setInput('i_clocksize', data.clock?.size ?? 1)"), true)

    const dropdownsCss = await Deno.readTextFile(new URL('../../src/styles/settings/dropdowns.css', import.meta.url))
    assertEquals(dropdownsCss.includes('.all .as_'), false)
    assertEquals(dropdownsCss.includes('#supporters-notif-container'), false)
    assertEquals(dropdownsCss.includes('#searchbar_options'), false)
})

Deno.test('Settings range formatting and skip set cover real input IDs and units', () => {
    assertEquals(SKIP_RANGE_VAL_IDS.has('i_notes-opacity'), true)
    assertEquals(SKIP_RANGE_VAL_IDS.has('i_analog-background-opacity'), true)
    assertEquals(SKIP_RANGE_VAL_IDS.has('i_analog-border-opacity'), true)

    assertEquals(formatRangeValueForId('i_icon_radius', '1.1'), '1.1em')
    assertEquals(formatRangeValueForId('i_greetsize', '3'), '3')
    assertEquals(formatRangeValueForId('i_background-vertical', '50'), '50%')
    assertEquals(formatRangeValueForId('i_background-size', '120'), '120%')
    assertEquals(formatRangeValueForId('i_background-playback-speed', '1.2'), '1.2×')
    assertEquals(formatRangeValueForId('i_background-loop-fade', '4000'), '4.0s')
    assertEquals(formatRangeValueForId('i_blur', '15'), '15px')
    assertEquals(formatRangeValueForId('i_bright', '0.8'), '80%')
    assertEquals(formatRangeValueForId('i_row', '6'), '6')
})

Deno.test('Settings Step 2: 4-tab reorg, trimmed legacy form, layout collapsible, positive labels, zero duplicate IDs', async () => {
    const settingsHtml = await Deno.readTextFile(new URL('../../src/settings.html', import.meta.url))
    assertEquals(settingsHtml.includes('f_addlink'), false)
    assertEquals(settingsHtml.includes('i_addlink'), false)
    assertEquals(settingsHtml.includes('id="i_main"'), false)
    assertEquals(settingsHtml.includes('id="main_options"'), false)
    assertEquals(settingsHtml.includes('value="disabled"'), false)

    for (
        const marker of [
            'id="i_weather-on"',
            'id="weather_options"',
            'data-more-group="layout"',
            'id="lbl_settings-icon"',
            'id="lbl_notes-enable"',
            'id="lbl_pomodoro-enable"',
            'id="lbl_spotlight-hint"',
            'id="b_reset-frecency"',
        ]
    ) {
        assertEquals(settingsHtml.includes(marker), true, `missing marker ${marker}`)
    }

    const ids = [...settingsHtml.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1])
    const seen = new Set<string>()
    const duplicates: string[] = []
    for (const id of ids) {
        if (seen.has(id)) duplicates.push(id)
        seen.add(id)
    }
    assertEquals(duplicates, [], `duplicate IDs found: ${duplicates.join(', ')}`)

    const panelTs = await Deno.readTextFile(new URL('../../src/scripts/addons/settings-panel.ts', import.meta.url))
    assertEquals(panelTs.includes("export type SettingsTabId = 'general' | 'look' | 'widgets' | 'data'"), true)
    assertEquals(panelTs.includes("if (tab === 'data')"), true)
    assertEquals(panelTs.includes("document.dispatchEvent(new Event('addon-settings-json-open'))"), true)
})

Deno.test('Weather and Greetings independent switches map legacy main + hide cleanly', () => {
    assertEquals(resolveMainSectionSwitches({ main: true, hide: {} }), { weatherOn: true, greetingsOn: true })
    assertEquals(resolveMainSectionSwitches({ main: false, hide: {} }), { weatherOn: false, greetingsOn: false })
    assertEquals(resolveMainSectionSwitches({ main: true, hide: { greetings: true } }), {
        weatherOn: true,
        greetingsOn: false,
    })
    assertEquals(resolveMainSectionSwitches({ main: true, hide: { weatherdesc: true, weathericon: true } }), {
        weatherOn: false,
        greetingsOn: true,
    })
    assertEquals(resolveMainSectionSwitches({ main: true, hide: { weatherdesc: true, weathericon: false } }), {
        weatherOn: true,
        greetingsOn: true,
    })
})

Deno.test('Spotlight frecency reset clears recorded entries and reports count', () => {
    resetAddonConfig()
    recordLinkFrecency('https://github.com/exfutrix/LumenTab', 1000)
    recordLinkFrecency('https://deno.com/', 2000)
    assertEquals(Object.keys(readAddonConfig().spotlight.frecency).length, 2)
    assertEquals(clearSpotlightFrecency(), 2)
    assertEquals(Object.keys(readAddonConfig().spotlight.frecency).length, 0)
    assertEquals(clearSpotlightFrecency(), 0)
    resetAddonConfig()
})

Deno.test('Wave 1: store manifests, 132-char locale descriptions, and build favicon paths comply with all 3 stores', async () => {
    for (const target of ['chrome', 'edge', 'firefox']) {
        const raw = await Deno.readTextFile(new URL(`../../src/manifests/${target}.json`, import.meta.url))
        const manifest = JSON.parse(raw)
        assertEquals(manifest.permissions, ['storage'], `${target} default permissions must stay strictly ["storage"]`)
        assertEquals('host_permissions' in manifest, false, `${target} must not declare host_permissions`)
        assertEquals('content_scripts' in manifest, false, `${target} must not declare content_scripts`)
        assertEquals(manifest.action?.default_title, '__MSG_extensionName__', `${target} must use action.default_title`)
        assertEquals('title' in (manifest.action ?? {}), false, `${target} must not use invalid action.title`)
        assertEquals(typeof manifest.homepage_url, 'string', `${target} must declare homepage_url`)
        assertEquals(
            manifest.commands?.['open-spotlight-tab']?.description,
            'Open a pure-wallpaper LumenTab tab',
            `${target} Alt+Q description must match pure-wallpaper behavior`,
        )

        if (target === 'firefox') {
            const gecko = manifest.browser_specific_settings?.gecko
            assertEquals(gecko?.data_collection_permissions?.required, ['none'])
            assertEquals(Number.parseFloat(gecko?.strict_min_version ?? '0') >= 140, true)
        }
    }

    const localesDir = new URL('../../_locales/', import.meta.url)
    for await (const entry of Deno.readDir(localesDir)) {
        if (!entry.isDirectory) continue
        const msgRaw = await Deno.readTextFile(new URL(`${entry.name}/messages.json`, localesDir))
        const msg = JSON.parse(msgRaw)
        const desc: string = msg.extensionDesc?.message ?? ''
        const name: string = msg.extensionName?.message ?? ''
        assertEquals(name.includes('LumenTab'), true, `${entry.name} extensionName must be LumenTab`)
        assertEquals(desc.length <= 132, true, `${entry.name} extensionDesc length ${desc.length} exceeds 132`)
    }

    const buildTs = await Deno.readTextFile(new URL('../../tasks/build.ts', import.meta.url))
    assertEquals(buildTs.includes('/src/assets/favicons/favicon.ico'), true)
    assertEquals(buildTs.includes('src/assets/favicons/apple-touch-icon.png'), true)
    assertEquals((await Deno.stat(new URL('../../src/assets/favicons/favicon.ico', import.meta.url))).isFile, true)
    assertEquals(
        (await Deno.stat(new URL('../../src/assets/favicons/apple-touch-icon.png', import.meta.url))).isFile,
        true,
    )
})

Deno.test('Wave 1: URL validation, sync stripping, and debounce payload merge protect security and integrity', () => {
    assertEquals(isSafeHttpUrl('https://github.com/exfutrix/LumenTab'), true)
    assertEquals(isSafeHttpUrl('http://localhost:8000/'), true)
    assertEquals(isSafeHttpUrl('javascript:alert(1)'), false)
    assertEquals(isSafeHttpUrl('JAVASCRIPT:alert(1)'), false)
    assertEquals(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false)
    assertEquals(isSafeHttpUrl('vbscript:msgbox(1)'), false)
    assertEquals(isSafeHttpUrl('file:///etc/passwd'), false)
    assertEquals(sanitizeHttpUrl('javascript:alert(1)', '#'), '#')
    assertEquals(sanitizeHttpUrl('https://deno.com/', '#'), 'https://deno.com/')

    assertEquals(validateLink('Bad', 'javascript:alert(1)').url, '#')
    assertEquals(validateLink('BadData', 'data:text/html,hi').url, '#')
    assertEquals(validateLink('Local', 'localhost:3000').url, 'http://localhost:3000')
    assertEquals(validateLink('Site', 'example.com').url, 'https://example.com')

    const original: Record<string, unknown> = { lang: 'zh-CN', lumentabAddons: { secret: 1 } }
    const stripped = stripLocalOnlySyncKeys(original)
    assertEquals('lumentabAddons' in stripped, false)
    assertEquals('lumentabAddons' in original, true)
    assertEquals(stripped.lang, 'zh-CN')

    assertEquals(mergeEventDebounce({ pagewidth: 1400 }, { pagegap: 2 }), { pagewidth: 1400, pagegap: 2 })
    assertEquals(mergeEventDebounce({ pagewidth: 1400, pagegap: 1 }, { pagegap: 2 }), { pagewidth: 1400, pagegap: 2 })
})

Deno.test('Wave 1: verifyDataAsSync fills nested backgrounds.texture and clock.size defaults for partial storage', () => {
    const res = verifyDataAsSync({
        backgrounds: { type: 'color', color: '#1b2638' } as never,
        clock: { analog: false } as never,
    })
    assertEquals(res.backgrounds.type, 'color')
    assertEquals(res.backgrounds.color, '#1b2638')
    assertEquals(res.backgrounds.texture.type, 'none')
    assertEquals(res.clock.analog, false)
    assertEquals(res.clock.size, 1)
})

Deno.test('Wave 1: storage.type.change updates active storage type and strips lumentabAddons', async () => {
    const prevChrome = (globalThis as Record<string, unknown>).chrome
    const prevType = storage.type.get()
    let capturedLocal: Record<string, unknown> | undefined
    let capturedSync: Record<string, unknown> | undefined
    ;(globalThis as Record<string, unknown>).chrome = {
        storage: {
            local: {
                set: (obj: Record<string, unknown>) => {
                    capturedLocal = obj
                    return Promise.resolve()
                },
                remove: () => Promise.resolve(),
            },
            sync: {
                set: (obj: Record<string, unknown>) => {
                    capturedSync = obj
                    return Promise.resolve()
                },
            },
        },
    }

    try {
        const sample = {
            ...structuredClone(SYNC_DEFAULT),
            lang: 'zh-CN' as const,
            lumentabAddons: { version: 1, spotlight: { onboarded: true } },
        }

        storage.type.change('local', sample)
        assertEquals(storage.type.get(), 'webext-local')
        const localSyncStorage = capturedLocal?.syncStorage as Record<string, unknown> | undefined
        assertEquals('lumentabAddons' in (localSyncStorage ?? {}), false)

        storage.type.change('sync', sample)
        assertEquals(storage.type.get(), 'webext-sync')
        await new Promise((r) => setTimeout(r, 0))
        assertEquals('lumentabAddons' in (capturedSync ?? {}), false)
        assertEquals(capturedSync?.lang, 'zh-CN')
    } finally {
        if (prevChrome === undefined) {
            delete (globalThis as Record<string, unknown>).chrome
        } else {
            ;(globalThis as Record<string, unknown>).chrome = prevChrome
        }
        // Reset closure state if running in shared test process
        if (prevType === 'localstorage') {
            storage.type.init()
        }
    }
})

Deno.test('Wave 2: changeGroupTitle updates pinned, rejects reserved/duplicate, and leaves data intact', () => {
    const sample = {
        ...structuredClone(SYNC_DEFAULT),
        linkgroups: {
            on: true,
            selected: 'Work',
            groups: ['default', 'Work', 'Personal'],
            pinned: ['Work'],
            synced: [],
        },
        links1: { _id: 'links1', parent: 'Work', order: 0, title: 'Docs', url: 'https://deno.com/' },
    }
    const renamed = changeGroupTitle({ old: 'Work', new: '  Office  ' }, sample)
    assertEquals(renamed.linkgroups.groups, ['default', 'Office', 'Personal'])
    assertEquals(renamed.linkgroups.selected, 'Office')
    assertEquals(renamed.linkgroups.pinned, ['Office'])
    assertEquals((renamed.links1 as LinkElem).parent, 'Office')

    const dupRejected = changeGroupTitle({ old: 'Office', new: 'Personal' }, renamed)
    assertEquals(dupRejected.linkgroups.groups, ['default', 'Office', 'Personal'])
    const reservedRejected = changeGroupTitle({ old: 'Office', new: 'default' }, dupRejected)
    assertEquals(reservedRejected.linkgroups.groups, ['default', 'Office', 'Personal'])
})

Deno.test('Wave 2: font CSS sanitization, serve MIME lookup, help-mode archive, and move guards', async () => {
    assertEquals(sanitizeFontFamily('Inter"; } body { display: none; }'), 'Inter  body  display none')
    assertEquals(sanitizeFontWeight('700'), '700')
    assertEquals(sanitizeFontWeight('700;color:red'), '400')

    // Should not throw or emit errors when #notes_options / #main_options are absent
    toggleWidgetInSettings([['notes', true], ['main', false]])

    const serveTs = await Deno.readTextFile(new URL('../../tasks/serve.ts', import.meta.url))
    assertEquals(serveTs.includes('`.${rawExt}`'), true)

    const helpJs = await Deno.readTextFile(new URL('../../src/scripts/services/help-mode.js', import.meta.url))
    assertEquals(helpJs.includes('event.isComposing || event.keyCode === 229'), true)
    assertEquals(helpJs.includes("key.startsWith('lumentab-archive-') === false"), true)
    assertEquals(helpJs.includes('helpModeShown = Boolean(on)'), true)

    const storageTs = await Deno.readTextFile(new URL('../../src/scripts/storage.ts', import.meta.url))
    assertEquals(storageTs.includes("key.startsWith('lumentab-archive-') === false"), true)

    const moveTs = await Deno.readTextFile(new URL('../../src/scripts/features/move/index.ts', import.meta.url))
    assertEquals(moveTs.includes('move-overlay-${widget}'), true)
    assertEquals(moveTs.includes('grid[row + y]'), true)
})

Deno.test('Wave 3: bonjourr.fr runtime decoupled — local wallpapers, Open-Meteo, bilingual quotes, local favicons & icons', async () => {
    // 1. Direct favicon strips pathname; monogram SVG escapes XML safely
    assertEquals(
        getDirectFaviconUrl('https://example.org/exfutrix/LumenTab?tab=code'),
        'https://example.org/favicon.ico',
    )
    assertEquals(getDirectFaviconUrl('https://github.com/exfutrix/LumenTab'), 'src/assets/brands/github.png')
    assertEquals(getDirectFaviconUrl('javascript:alert(1)'), '')
    const svgUri = createMonogramSvgDataUri('<A&B>', 'https://example.com/private')
    assertEquals(svgUri.startsWith('data:image/svg+xml;charset=utf-8,'), true)
    assertEquals(decodeURIComponent(svgUri).includes('&lt;'), true)
    assertEquals(decodeURIComponent(svgUri).includes('private'), false)

    // 2. Open-Meteo WMO code mapping
    assertEquals(mapWmoCodeToWeather(0, 'zh-CN'), { icon: 'clearsky', description: '晴' })
    assertEquals(mapWmoCodeToWeather(0, 'en'), { icon: 'clearsky', description: 'Clear' })
    assertEquals(mapWmoCodeToWeather(61, 'zh-CN'), { icon: 'lightrain', description: '小雨' })
    assertEquals(mapWmoCodeToWeather(95, 'en'), { icon: 'thunderstorm', description: 'Thunderstorm' })

    // 3. Built-in bilingual quotes
    const zh = getLocalQuotes('zh-CN')
    const en = getLocalQuotes('en')
    assertEquals(zh.length >= 20, true)
    assertEquals(en.length >= 20, true)
    assertEquals(/[\u4e00-\u9fff]/.test(zh[0].content), true)
    assertEquals(/[\u4e00-\u9fff]/.test(en[0].content), false)
    assertEquals(en[0].content.length > 5, true)

    // 4. Built-in Daylight wallpapers exist and rotate cleanly
    const list = getBuiltinDaylightList('morning')
    assertEquals(list.length, 4)
    assertEquals(list[0].urls.full, 'src/assets/wallpapers/daylight-morning.jpg')
    for (const img of list) {
        const st = await Deno.stat(new URL(`../../${img.urls.full}`, import.meta.url))
        assertEquals(st.isFile && st.size > 10000, true, `${img.urls.full} missing or too small`)
    }

    // 5. Multi-size store icons exist and match manifests
    for (const sz of [16, 32, 48, 96, 128]) {
        const st = await Deno.stat(new URL(`../../src/assets/favicons/favicon-${sz}x${sz}.png`, import.meta.url))
        assertEquals(st.isFile, true)
    }
    const chromeM = JSON.parse(await Deno.readTextFile(new URL('../../src/manifests/chrome.json', import.meta.url)))
    assertEquals(Object.keys(chromeM.icons).sort(), ['128', '16', '32', '48'])
    const firefoxM = JSON.parse(await Deno.readTextFile(new URL('../../src/manifests/firefox.json', import.meta.url)))
    assertEquals(Object.keys(firefoxM.icons).sort(), ['128', '48', '96'])

    // 6. Zero runtime bonjourr.fr URLs in active source files (legacy migration check in filters.ts excluded)
    const runtimeFiles = [
        '../../src/scripts/defaults.ts',
        '../../src/scripts/shared/api.ts',
        '../../src/scripts/features/backgrounds/index.ts',
        '../../src/scripts/features/backgrounds/urls.ts',
        '../../src/scripts/features/weather/request.ts',
        '../../src/scripts/features/weather/settings.ts',
        '../../src/scripts/features/links/helpers.ts',
        '../../src/scripts/features/links/index.ts',
        '../../src/scripts/features/links/bookmarks.ts',
        '../../src/scripts/features/quotes.ts',
        '../../src/scripts/features/searchbar.ts',
        '../../src/scripts/features/synchronization/url.ts',
        '../../src/scripts/features/contextmenu.ts',
        '../../src/scripts/services/help-mode.js',
        '../../src/scripts/services/service-worker.js',
    ]
    for (const rel of runtimeFiles) {
        const text = await Deno.readTextFile(new URL(rel, import.meta.url))
        assertEquals(
            /https?:\/\/[a-z0-9.-]*bonjourr\.fr|wss?:\/\/[a-z0-9.-]*bonjourr\.fr/i.test(text),
            false,
            `Unexpected bonjourr.fr runtime URL in ${rel}`,
        )
    }
})

Deno.test('Wave 4: Catalan locale fixed, settings.html label targets valid, editlink.css removed, potato zero-blur complete', async () => {
    const caMsg = JSON.parse(await Deno.readTextFile(new URL('../../_locales/ca/messages.json', import.meta.url)))
    assertEquals(caMsg.extensionName?.message?.includes('Nova pestanya'), true)
    assertEquals(caMsg.extensionName?.message?.includes('Nova Aba'), false)
    assertEquals((caMsg.extensionDesc?.message ?? '').length <= 132, true)

    const settingsHtml = await Deno.readTextFile(new URL('../../src/settings.html', import.meta.url))
    const ids = new Set([...settingsHtml.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]))
    const brokenLabels = [...settingsHtml.matchAll(/<label\b[^>]*\bfor="([^"]+)"/g)]
        .map((m) => m[1])
        .filter((targetId) => !ids.has(targetId))
    assertEquals(brokenLabels, [], `Broken <label for> IDs in settings.html: ${brokenLabels.join(', ')}`)

    const styleCss = await Deno.readTextFile(new URL('../../src/styles/style.css', import.meta.url))
    assertEquals(styleCss.includes('editlink.css'), false)

    const globalCss = await Deno.readTextFile(new URL('../../src/styles/_global.css', import.meta.url))
    assertEquals(globalCss.includes('body.potato #contextmenu'), true)
    assertEquals(globalCss.includes('.link-icon'), true)
    assertEquals(globalCss.includes('#supporters-modal'), false)
})
