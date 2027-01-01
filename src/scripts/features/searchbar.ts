import { SEARCHBAR_ENGINES } from '../defaults.ts'
import { isSafeHttpUrl, stringMaxSize } from '../shared/generic.ts'
import { tradThis } from '../utils/translations.ts'
import { eventDebounce } from '../utils/debounce.ts'
import { storage } from '../storage.ts'
import { networkForm } from '../shared/form.ts'
import { setInput, toggleSettingsDropdown } from '../settings.ts'
import { showAddonToast } from '../addons/addon-toast.ts'
import { addonText } from '../addons/addon-i18n.ts'

import type { SearchEngines } from '../../types/shared.ts'
import type { Searchbar } from '../../types/sync.ts'

type SearchbarUpdate = {
    engine?: string
    newtab?: boolean
    request?: true
}

const domainPattern = /^(?!.*\s)(?:https?:\/\/)?([a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*\.[a-zA-Z0-9-]{2,})/i

/**
 * Validates a custom search engine URL template for Spotlight fallback search.
 * Requires an http(s) URL containing `%s` with no whitespace.
 */
export function validateSearchTemplate(
    raw: string,
): { ok: true; value: string } | { ok: false; reason: 'url' | 'placeholder' } {
    const value = raw.trim()
    if (!value) {
        return { ok: true, value: '' }
    }
    if (!value.includes('%s')) {
        return { ok: false, reason: 'placeholder' }
    }
    if (!domainPattern.test(value) || !isSafeHttpUrl(value.replace('%s', 'test'))) {
        return { ok: false, reason: 'url' }
    }
    return { ok: true, value: stringMaxSize(value, 512) }
}

/**
 * Updates Spotlight's fallback search engine preferences stored under `sync.searchbar`.
 * The legacy on-page searchbar widget has been retired in favor of Spotlight.
 */
export function searchbar(_init?: Searchbar, update?: SearchbarUpdate): void {
    if (update) {
        void updateSearchbar(update)
    }
}

async function updateSearchbar({ engine, newtab, request }: SearchbarUpdate): Promise<void> {
    const data = await storage.sync.get()
    const current = data.searchbar

    if (!current) {
        return
    }

    current.on = false

    if (isValidEngine(engine)) {
        toggleSettingsDropdown('searchbar_request', engine === 'custom')
        current.engine = engine
        setInput('i_sbengine', engine)
    }

    if (newtab !== undefined) {
        current.newtab = newtab
    }

    if (request) {
        const form = document.querySelector<HTMLFormElement>('#f_sbrequest')
        if (!form) {
            return
        }

        const customEngineForm = networkForm('f_sbrequest')
        const formdata = new FormData(form)
        const rawValue = formdata.get('sbrequest')?.toString() ?? ''
        const inputEl = document.getElementById('i_sbrequest') as HTMLInputElement | null
        const check = validateSearchTemplate(rawValue)

        if (!check.ok) {
            inputEl?.setAttribute('aria-invalid', 'true')
            customEngineForm.warn(
                tradThis(check.reason === 'url' ? 'URL seems wrong' : 'No %s present in URL'),
            )
            showAddonToast(
                addonText(
                    '搜索引擎模板无效，需为 http(s) 网址并包含 %s 且不含空格（例如 https://example.com/?q=%s）',
                    'Invalid search template: must be an http(s) URL containing %s',
                ),
            )
            return
        }

        inputEl?.removeAttribute('aria-invalid')
        current.request = check.value
        customEngineForm.accept()
    }

    eventDebounce({ searchbar: current })

    document.dispatchEvent(
        new CustomEvent('updateSettingsBeforeInit', {
            detail: {
                key: 'searchbar',
                value: current,
            },
        }),
    )
}

function isValidEngine(str = ''): str is SearchEngines {
    return SEARCHBAR_ENGINES.includes(str as SearchEngines)
}
