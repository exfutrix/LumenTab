import { isSafeHttpUrl } from '../../shared/generic.ts'
import { tradThis } from '../../utils/translations.ts'
import type { Sync } from '../../../types/sync.ts'

export async function receiveFromURL(url = ''): Promise<Sync> {
    if (!isSafeHttpUrl(url)) {
        throw new Error(getDistantError('URL'))
    }

    let resp: Response
    try {
        resp = await fetch(url)
    } catch (_) {
        throw new Error(getDistantError('FAIL'))
    }

    if (!resp.ok) {
        throw new Error(getDistantError('FAIL'))
    }

    try {
        return JSON.parse(await resp.text())
    } catch (_) {
        throw new Error(getDistantError('JSON'))
    }
}

export async function isDistantUrlValid(url = ''): Promise<boolean> {
    try {
        await receiveFromURL(url)
        return true
    } catch (_) {
        return false
    }
}

function getDistantError(key: 'URL' | 'FAIL' | 'JSON'): string {
    switch (key) {
        case 'URL':
            return tradThis('Not a valid URL')
        case 'FAIL':
            return tradThis('Cannot access resource right now')
        case 'JSON':
            return tradThis('Response is not valid JSON')
    }
}
