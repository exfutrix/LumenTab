import type { BackgroundImage } from '../../../types/shared.ts'

export type DaylightSlot = 'morning' | 'noon' | 'evening' | 'night'

export const BUILTIN_DAYLIGHT_IMAGES: Record<DaylightSlot, BackgroundImage> = {
    morning: {
        format: 'image',
        color: '#5a5a5f',
        urls: {
            full: 'src/assets/wallpapers/daylight-morning.jpg',
            small: 'src/assets/wallpapers/daylight-morning.jpg',
        },
        name: 'Daylight Morning',
        city: 'LumenTab',
        username: 'Pudelek',
    },
    noon: {
        format: 'image',
        color: '#7a7e83',
        urls: {
            full: 'src/assets/wallpapers/daylight-noon.jpg',
            small: 'src/assets/wallpapers/daylight-noon.jpg',
        },
        name: 'Daylight Noon',
        city: 'LumenTab',
        username: 'Michal Klajban',
    },
    evening: {
        format: 'image',
        color: '#906d61',
        urls: {
            full: 'src/assets/wallpapers/daylight-evening.jpg',
            small: 'src/assets/wallpapers/daylight-evening.jpg',
        },
        name: 'Daylight Evening',
        city: 'LumenTab',
        username: 'NicolasAlbuquerqueWolf',
    },
    night: {
        format: 'image',
        color: '#3b4d69',
        urls: {
            full: 'src/assets/wallpapers/daylight-night.jpg',
            small: 'src/assets/wallpapers/daylight-night.jpg',
        },
        name: 'Daylight Night',
        city: 'LumenTab',
        username: 'Pravin Mishra',
    },
}

const SLOT_ORDER: DaylightSlot[] = ['morning', 'noon', 'evening', 'night']

export function normalizeDaylightSlot(period?: string): DaylightSlot {
    switch (period) {
        case 'morning':
        case 'dawn':
            return 'morning'
        case 'noon':
        case 'day':
        case 'afternoon':
            return 'noon'
        case 'evening':
        case 'dusk':
            return 'evening'
        case 'night':
            return 'night'
        default: {
            const hour = new Date().getHours()
            if (hour >= 5 && hour < 10) return 'morning'
            if (hour >= 10 && hour < 17) return 'noon'
            if (hour >= 17 && hour < 21) return 'evening'
            return 'night'
        }
    }
}

export function getBuiltinDaylightList(period?: string): BackgroundImage[] {
    const start = SLOT_ORDER.indexOf(normalizeDaylightSlot(period))
    const rotated = [...SLOT_ORDER.slice(start), ...SLOT_ORDER.slice(0, start)]
    return rotated.map((slot) => ({
        ...BUILTIN_DAYLIGHT_IMAGES[slot],
        urls: { ...BUILTIN_DAYLIGHT_IMAGES[slot].urls },
    }))
}
