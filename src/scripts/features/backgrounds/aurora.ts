import { updateCredits } from './credits.ts'

export type AuroraPresetId = 'borealis' | 'midnight' | 'dusk' | 'jade' | 'ocean' | 'dawn'

export interface AuroraPreset {
    id: AuroraPresetId
    zh: string
    en: string
    base: string
    c1: string
    c2: string
    c3: string
}

export const AURORA_PRESETS: ReadonlyArray<AuroraPreset> = [
    {
        id: 'borealis',
        zh: '北极极光',
        en: 'Aurora Borealis',
        base: '#071321',
        c1: '#0fa98c',
        c2: '#1e6fa8',
        c3: '#4a3a8c',
    },
    {
        id: 'midnight',
        zh: '午夜靛蓝',
        en: 'Midnight Indigo',
        base: '#090d1e',
        c1: '#1c3370',
        c2: '#45296b',
        c3: '#174d7a',
    },
    {
        id: 'dusk',
        zh: '暮色余晖',
        en: 'Dusk Silk',
        base: '#161224',
        c1: '#9e445c',
        c2: '#b56b38',
        c3: '#3a2658',
    },
    {
        id: 'jade',
        zh: '翡翠山岚',
        en: 'Jade Canopy',
        base: '#081917',
        c1: '#176b5b',
        c2: '#2c7d78',
        c3: '#12363c',
    },
    {
        id: 'ocean',
        zh: '深海星云',
        en: 'Deep Ocean',
        base: '#061326',
        c1: '#11528c',
        c2: '#1c859e',
        c3: '#1f2f6e',
    },
    {
        id: 'dawn',
        zh: '晨雾微光',
        en: 'Dawn Mist',
        base: '#181d2b',
        c1: '#7c566e',
        c2: '#a17e64',
        c3: '#365578',
    },
]

export function getAuroraPreset(id?: string): AuroraPreset {
    return AURORA_PRESETS.find((preset) => preset.id === id) ?? AURORA_PRESETS[0]
}

export function applyAuroraBackground(presetId?: string): AuroraPreset {
    const preset = getAuroraPreset(presetId)
    const root = document.documentElement

    root.style.setProperty('--aurora-base', preset.base)
    root.style.setProperty('--aurora-c1', preset.c1)
    root.style.setProperty('--aurora-c2', preset.c2)
    root.style.setProperty('--aurora-c3', preset.c3)
    root.style.setProperty('--average-color', preset.base)

    const mediaWrapper = document.getElementById('background-media')
    mediaWrapper?.replaceChildren()

    const wrapper = document.getElementById('background-wrapper')
    wrapper?.setAttribute('data-type', 'aurora')
    wrapper?.classList.remove('hidden')

    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', preset.base)
    updateCredits(undefined)
    document.dispatchEvent(new CustomEvent('addon-background-applied', { detail: { color: preset.base } }))

    return preset
}
