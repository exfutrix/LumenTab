import type { SoundId } from './ambient-audio.ts'
import { createEmptyTracks, DEFAULT_POMODORO_AUTO_AUDIO, SOUND_IDS, SOUNDSCAPE_PRESETS } from './soundscape-presets.ts'

export type RainMode = 'off' | 'window'
export type RainDensity = 'light' | 'heavy'

export interface OklchPaletteMeta {
    hue: number
    chroma: number
    avgLuma: number
    clockZoneLuma: number
    rawAvgLuma?: number
    rawClockZoneLuma?: number
    polarity: 'light' | 'dark'
    scrimAlpha: number
    accentColor: string
}

export interface SoundscapePrefs {
    rainMode: RainMode
    rainDensity: RainDensity
    tracks: Record<SoundId, number>
    pomodoroAutoAudio: boolean
    lastPresetId: string
}

export interface FrecencyEntry {
    count: number
    lastUsed: number
}

export interface AddonConfig {
    version: 1
    groupSwitch: {
        collapsed: boolean
    }
    soundscape: SoundscapePrefs
    oklch: OklchPaletteMeta | null
    spotlight: {
        frecency: Record<string, FrecencyEntry>
        onboarded?: boolean
    }
    onlineEnhance: {
        enabled: boolean
    }
}

export const ADDON_CONFIG_KEY = 'lumentab-addons-v1'
export const LEGACY_GROUP_COLLAPSE_KEY = 'bonjourr-addon-groups-collapsed'
export const LEGACY_SOUNDSCAPE_KEY = 'bonjourr-addon-soundscape'
export const LEGACY_OKLCH_KEY = 'bonjourr-addon-oklch-v1'

const MAX_FRECENCY_ENTRIES = 200
const HALF_LIFE_MS = 14 * 24 * 60 * 60 * 1000

function clamp(v: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, v))
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function createDefaultSoundscapePrefs(): SoundscapePrefs {
    return {
        rainMode: 'off',
        rainDensity: 'light',
        tracks: createEmptyTracks(),
        pomodoroAutoAudio: DEFAULT_POMODORO_AUTO_AUDIO,
        lastPresetId: SOUNDSCAPE_PRESETS[0].id,
    }
}

export function createDefaultAddonConfig(): AddonConfig {
    return {
        version: 1,
        groupSwitch: {
            collapsed: false,
        },
        soundscape: createDefaultSoundscapePrefs(),
        oklch: null,
        spotlight: {
            frecency: {},
            onboarded: false,
        },
        onlineEnhance: {
            enabled: false,
        },
    }
}

export function sanitizeSoundscapePrefs(raw: unknown): SoundscapePrefs {
    const fallback = createDefaultSoundscapePrefs()
    if (!isRecord(raw)) {
        return fallback
    }

    const tracks = createEmptyTracks()
    const rawTracks = isRecord(raw.tracks) ? raw.tracks : undefined
    for (const id of SOUND_IDS) {
        const val = rawTracks?.[id]
        tracks[id] = typeof val === 'number' && Number.isFinite(val) ? clamp(val, 0, 1) : 0
    }

    const rainMode: RainMode = raw.rainMode === 'window' || raw.rain === true ? 'window' : 'off'

    const rainDensity: RainDensity = raw.rainDensity === 'heavy' ? 'heavy' : 'light'
    const lastPresetId = typeof raw.lastPresetId === 'string' &&
            SOUNDSCAPE_PRESETS.some((item) => item.id === raw.lastPresetId)
        ? raw.lastPresetId
        : SOUNDSCAPE_PRESETS[0].id

    return {
        rainMode,
        rainDensity,
        tracks,
        pomodoroAutoAudio: raw.pomodoroAutoAudio === true,
        lastPresetId,
    }
}

export function sanitizeOklchMeta(raw: unknown): OklchPaletteMeta | null {
    if (!isRecord(raw)) {
        return null
    }
    if (typeof raw.hue !== 'number' || !Number.isFinite(raw.hue)) {
        return null
    }
    if (typeof raw.chroma !== 'number' || !Number.isFinite(raw.chroma)) {
        return null
    }

    const hue = Math.round((((raw.hue % 360) + 360) % 360) * 10) / 10
    const chroma = Math.round(clamp(raw.chroma, 0.04, 0.11) * 1000) / 1000
    const avgLuma = typeof raw.avgLuma === 'number' && Number.isFinite(raw.avgLuma)
        ? Math.round(clamp(raw.avgLuma, 0, 1) * 1000) / 1000
        : 0.25
    const clockZoneLuma = typeof raw.clockZoneLuma === 'number' && Number.isFinite(raw.clockZoneLuma)
        ? Math.round(clamp(raw.clockZoneLuma, 0, 1) * 1000) / 1000
        : avgLuma
    const rawAvgLuma = typeof raw.rawAvgLuma === 'number' && Number.isFinite(raw.rawAvgLuma)
        ? Math.round(clamp(raw.rawAvgLuma, 0, 1) * 1000) / 1000
        : avgLuma
    const rawClockZoneLuma = typeof raw.rawClockZoneLuma === 'number' && Number.isFinite(raw.rawClockZoneLuma)
        ? Math.round(clamp(raw.rawClockZoneLuma, 0, 1) * 1000) / 1000
        : clockZoneLuma
    const polarity: 'light' | 'dark' = raw.polarity === 'light' || raw.polarity === 'dark'
        ? raw.polarity
        : avgLuma >= 0.58
        ? 'light'
        : 'dark'
    const scrimAlpha = typeof raw.scrimAlpha === 'number' && Number.isFinite(raw.scrimAlpha)
        ? Math.round(clamp(raw.scrimAlpha, 0, 0.26) * 1000) / 1000
        : clockZoneLuma > 0.68
        ? Math.round((0.18 + Math.min(1, (clockZoneLuma - 0.68) / 0.32) * 0.08) * 1000) / 1000
        : 0
    const accentColor = typeof raw.accentColor === 'string' && raw.accentColor.startsWith('oklch(')
        ? raw.accentColor
        : `oklch(0.740 ${chroma.toFixed(3)} ${hue.toFixed(1)})`

    return {
        hue,
        chroma,
        avgLuma,
        clockZoneLuma,
        rawAvgLuma,
        rawClockZoneLuma,
        polarity,
        scrimAlpha,
        accentColor,
    }
}

export function computeDecayedFrecency(entry: FrecencyEntry | undefined, now = Date.now()): number {
    if (!entry || entry.count <= 0) {
        return 0
    }
    const ageMs = Math.max(0, now - entry.lastUsed)
    return entry.count * Math.pow(0.5, ageMs / HALF_LIFE_MS)
}

export function computeFrecencyBoost(entry: FrecencyEntry | undefined, now = Date.now()): number {
    const decayed = computeDecayedFrecency(entry, now)
    if (decayed <= 0) {
        return 0
    }
    return Math.round(Math.min(220, Math.log2(1 + decayed) * 55))
}

export function sanitizeFrecencyMap(raw: unknown, now = Date.now()): Record<string, FrecencyEntry> {
    if (!isRecord(raw)) {
        return {}
    }

    const entries: Array<[string, FrecencyEntry, number]> = []
    for (const [url, value] of Object.entries(raw)) {
        if (!url || (!url.startsWith('https://') && !url.startsWith('http://'))) {
            continue
        }
        if (!isRecord(value)) {
            continue
        }
        const count = typeof value.count === 'number' && Number.isFinite(value.count) && value.count > 0
            ? Math.min(100000, Math.floor(value.count))
            : 0
        const lastUsed = typeof value.lastUsed === 'number' && Number.isFinite(value.lastUsed) && value.lastUsed > 0
            ? Math.floor(value.lastUsed)
            : 0
        if (count <= 0 || lastUsed <= 0) {
            continue
        }
        const entry: FrecencyEntry = { count, lastUsed }
        entries.push([url, entry, computeDecayedFrecency(entry, now)])
    }

    entries.sort((a, b) => b[2] - a[2] || b[1].lastUsed - a[1].lastUsed)
    const trimmed: Record<string, FrecencyEntry> = {}
    for (const [url, entry] of entries.slice(0, MAX_FRECENCY_ENTRIES)) {
        trimmed[url] = entry
    }
    return trimmed
}

function sanitizeAddonConfig(raw: unknown): AddonConfig {
    if (!isRecord(raw)) {
        return createDefaultAddonConfig()
    }
    const groupRaw = isRecord(raw.groupSwitch) ? raw.groupSwitch : undefined
    const spotlightRaw = isRecord(raw.spotlight) ? raw.spotlight : undefined
    const onlineRaw = isRecord(raw.onlineEnhance) ? raw.onlineEnhance : undefined
    return {
        version: 1,
        groupSwitch: {
            collapsed: groupRaw?.collapsed === true,
        },
        soundscape: sanitizeSoundscapePrefs(raw.soundscape),
        oklch: sanitizeOklchMeta(raw.oklch),
        spotlight: {
            frecency: sanitizeFrecencyMap(spotlightRaw?.frecency),
            onboarded: spotlightRaw?.onboarded === true,
        },
        onlineEnhance: {
            enabled: onlineRaw?.enabled === true,
        },
    }
}

function safeParseJson(raw: string | null): unknown {
    if (!raw) {
        return null
    }
    try {
        return JSON.parse(raw)
    } catch {
        return null
    }
}

function dispatchConfigChanged(): void {
    if (typeof document !== 'undefined') {
        document.dispatchEvent(new Event('addon-config-changed'))
    }
}

function persistRawConfig(config: AddonConfig, emitEvent: boolean): void {
    try {
        localStorage.setItem(ADDON_CONFIG_KEY, JSON.stringify(config))
        if (emitEvent) {
            dispatchConfigChanged()
        }
    } catch {
        // Ignore private-mode storage restrictions.
    }
}

export function readAddonConfig(): AddonConfig {
    try {
        const existingRaw = localStorage.getItem(ADDON_CONFIG_KEY)
        if (existingRaw) {
            return sanitizeAddonConfig(safeParseJson(existingRaw))
        }

        // One-time migration from legacy per-addon localStorage keys
        const legacyCollapse = localStorage.getItem(LEGACY_GROUP_COLLAPSE_KEY)
        const legacySoundscape = localStorage.getItem(LEGACY_SOUNDSCAPE_KEY)
        const legacyOklch = localStorage.getItem(LEGACY_OKLCH_KEY)

        if (legacyCollapse === null && legacySoundscape === null && legacyOklch === null) {
            return createDefaultAddonConfig()
        }

        const migrated = createDefaultAddonConfig()
        if (legacyCollapse !== null) {
            migrated.groupSwitch.collapsed = legacyCollapse === '1'
        }
        if (legacySoundscape !== null) {
            migrated.soundscape = sanitizeSoundscapePrefs(safeParseJson(legacySoundscape))
        }
        if (legacyOklch !== null) {
            migrated.oklch = sanitizeOklchMeta(safeParseJson(legacyOklch))
        }

        persistRawConfig(migrated, false)
        localStorage.removeItem(LEGACY_GROUP_COLLAPSE_KEY)
        localStorage.removeItem(LEGACY_SOUNDSCAPE_KEY)
        localStorage.removeItem(LEGACY_OKLCH_KEY)
        return migrated
    } catch {
        return createDefaultAddonConfig()
    }
}

export function writeAddonConfig(config: AddonConfig, emitEvent = true): void {
    persistRawConfig(sanitizeAddonConfig(config), emitEvent)
}

export function setGroupCollapsedPref(collapsed: boolean): void {
    const config = readAddonConfig()
    config.groupSwitch.collapsed = collapsed
    writeAddonConfig(config)
}

export function setSoundscapePrefs(prefs: SoundscapePrefs): void {
    const config = readAddonConfig()
    config.soundscape = sanitizeSoundscapePrefs(prefs)
    writeAddonConfig(config)
}

export function setOklchSnapshot(meta: OklchPaletteMeta | null, emitEvent = false): void {
    const config = readAddonConfig()
    config.oklch = sanitizeOklchMeta(meta)
    writeAddonConfig(config, emitEvent)
}

export function isOnlineEnhanceEnabled(): boolean {
    return readAddonConfig().onlineEnhance.enabled
}

export function setOnlineEnhanceEnabled(enabled: boolean): void {
    const config = readAddonConfig()
    config.onlineEnhance = { enabled: Boolean(enabled) }
    writeAddonConfig(config, true)
}

export function normalizeFrecencyKey(url: string): string {
    try {
        return new URL(url).href
    } catch {
        return url.trim()
    }
}

export function getFrecencyEntry(
    map: Record<string, FrecencyEntry>,
    url: string,
): FrecencyEntry | undefined {
    const normalized = normalizeFrecencyKey(url)
    return map[normalized] ?? map[url]
}

export function recordLinkFrecency(url: string, now = Date.now()): void {
    if (!url || (!url.startsWith('https://') && !url.startsWith('http://'))) {
        return
    }
    const key = normalizeFrecencyKey(url)
    const config = readAddonConfig()
    const prev = getFrecencyEntry(config.spotlight.frecency, key)
    config.spotlight.frecency[key] = {
        count: (prev?.count ?? 0) + 1,
        lastUsed: Math.floor(now),
    }
    if (key !== url && url in config.spotlight.frecency) {
        delete config.spotlight.frecency[url]
    }
    config.spotlight.frecency = sanitizeFrecencyMap(config.spotlight.frecency, now)
    writeAddonConfig(config, true)
}

export function markSpotlightOnboarded(): void {
    const config = readAddonConfig()
    if (config.spotlight.onboarded) {
        return
    }
    config.spotlight.onboarded = true
    writeAddonConfig(config, true)
}

export function clearSpotlightFrecency(): number {
    const config = readAddonConfig()
    const count = Object.keys(config.spotlight.frecency).length
    if (count === 0) {
        return 0
    }
    config.spotlight.frecency = {}
    writeAddonConfig(config, true)
    return count
}

export function getExportableAddonConfig(): AddonConfig {
    return readAddonConfig()
}

export function importAddonConfig(raw: unknown): boolean {
    if (!isRecord(raw)) {
        return false
    }
    const current = readAddonConfig()
    const next: AddonConfig = {
        version: 1,
        groupSwitch: isRecord(raw.groupSwitch)
            ? { collapsed: raw.groupSwitch.collapsed === true }
            : current.groupSwitch,
        soundscape: 'soundscape' in raw ? sanitizeSoundscapePrefs(raw.soundscape) : current.soundscape,
        oklch: 'oklch' in raw ? sanitizeOklchMeta(raw.oklch) : current.oklch,
        spotlight: isRecord(raw.spotlight)
            ? {
                frecency: 'frecency' in raw.spotlight
                    ? sanitizeFrecencyMap(raw.spotlight.frecency)
                    : current.spotlight.frecency,
                onboarded: typeof raw.spotlight.onboarded === 'boolean'
                    ? raw.spotlight.onboarded
                    : current.spotlight.onboarded,
            }
            : current.spotlight,
        onlineEnhance: isRecord(raw.onlineEnhance) && typeof raw.onlineEnhance.enabled === 'boolean'
            ? { enabled: raw.onlineEnhance.enabled }
            : current.onlineEnhance,
    }
    writeAddonConfig(next, true)
    return true
}

export function resetAddonConfig(): void {
    try {
        localStorage.removeItem(ADDON_CONFIG_KEY)
        localStorage.removeItem(LEGACY_GROUP_COLLAPSE_KEY)
        localStorage.removeItem(LEGACY_SOUNDSCAPE_KEY)
        localStorage.removeItem(LEGACY_OKLCH_KEY)
        dispatchConfigChanged()
    } catch {
        // Ignore storage errors.
    }
}
