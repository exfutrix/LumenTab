import { assertEquals } from '@std/assert'
import '../init.ts'
import { evaluateSafeMath } from '../../src/scripts/addons/spotlight.ts'
import { matchesWithPinyin } from '../../src/scripts/addons/pinyin.ts'
import { buildMetaFromRgb } from '../../src/scripts/addons/oklch-guard.ts'
import { DEFAULT_POMODORO_AUTO_AUDIO, SOUNDSCAPE_PRESETS } from '../../src/scripts/addons/soundscape.ts'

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
