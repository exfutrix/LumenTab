import type { SoundId } from './ambient-audio.ts'

export interface SoundscapePreset {
    id: string
    label: string
    labelEn: string
    tracks: Partial<Record<SoundId, number>>
}

export const SOUND_IDS: readonly SoundId[] = [
    'river',
    'waves',
    'campfire',
    'droplets',
    'jungle',
    'light-rain',
    'rain-on-leaves',
]

export const SOUNDSCAPE_PRESETS: readonly SoundscapePreset[] = [
    {
        id: 'rain-campfire',
        label: '雨夜营火',
        labelEn: 'Rainy Campfire',
        tracks: { 'light-rain': 0.45, campfire: 0.35 },
    },
    {
        id: 'mountain-stream',
        label: '山间溪林',
        labelEn: 'Forest Creek',
        tracks: { jungle: 0.3, river: 0.4, droplets: 0.2 },
    },
    {
        id: 'ocean-drizzle',
        label: '听海微雨',
        labelEn: 'Coastal Drizzle',
        tracks: { waves: 0.45, 'rain-on-leaves': 0.3 },
    },
    {
        id: 'morning-rain',
        label: '清晨细雨',
        labelEn: 'Morning Rain',
        tracks: { 'light-rain': 0.35, droplets: 0.25, jungle: 0.2 },
    },
]

export const DEFAULT_POMODORO_AUTO_AUDIO = false

export function createEmptyTracks(): Record<SoundId, number> {
    return {
        river: 0,
        waves: 0,
        campfire: 0,
        droplets: 0,
        jungle: 0,
        'light-rain': 0,
        'rain-on-leaves': 0,
    }
}
