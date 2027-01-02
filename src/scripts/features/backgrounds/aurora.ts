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
        base: '#06111e',
        c1: '#18e0b8',
        c2: '#2b95f6',
        c3: '#7c5cff',
    },
    {
        id: 'midnight',
        zh: '午夜靛蓝',
        en: 'Midnight Indigo',
        base: '#080c1c',
        c1: '#3366ff',
        c2: '#7b4dff',
        c3: '#1ca7ec',
    },
    {
        id: 'dusk',
        zh: '暮色余晖',
        en: 'Dusk Silk',
        base: '#151022',
        c1: '#e85d75',
        c2: '#f08c42',
        c3: '#6b46c1',
    },
    {
        id: 'jade',
        zh: '翡翠山岚',
        en: 'Jade Canopy',
        base: '#071614',
        c1: '#1dd3a7',
        c2: '#32a8c2',
        c3: '#1f5c73',
    },
    {
        id: 'ocean',
        zh: '深海星云',
        en: 'Deep Ocean',
        base: '#051122',
        c1: '#1e88e5',
        c2: '#26d0ce',
        c3: '#4a5fd9',
    },
    {
        id: 'dawn',
        zh: '晨雾微光',
        en: 'Dawn Mist',
        base: '#161a28',
        c1: '#c97a99',
        c2: '#e3a876',
        c3: '#4b82b8',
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
