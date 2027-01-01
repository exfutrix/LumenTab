import { storage } from '../storage.ts'

import type { Hide } from '../../types/sync.ts'

export function resolveInitialHide(hide?: Hide): Hide {
    return {
        credits: true,
        ...hide,
    }
}

export async function hideElements(hide?: Hide, options?: { isEvent: true }): Promise<void> {
    const incoming = hide ?? {}

    if (options?.isEvent) {
        const sync = await storage.sync.get('hide')
        const newhide = {
            ...sync.hide, // ⚠️ sync must be first. If not, event doesn't save
            ...incoming,
        }

        await storage.sync.set({ hide: newhide })
    }

    const effective = options?.isEvent ? incoming : resolveInitialHide(incoming)

    for (const [key, val] of Object.entries(effective)) {
        for (const element of document.querySelectorAll(`[data-hide="${key}"]`)) {
            element?.classList.toggle('he_hidden', val)
        }
    }
}
