import { storage } from '../storage.ts'
import { siteLangs } from '../langs.ts'

import type { Local, Translations } from '../../types/local.ts'

type TranslationScope = 'interface' | 'settings' | 'all'

const translationScopes: Record<TranslationScope, string> = {
    interface: ':is(#show-settings, #contextmenu, #interface)',
    settings: '#settings',
    all: ':is(#show-settings, #contextmenu, #interface, #settings)',
}

let trns: Translations | undefined
let currentTrnsLang = 'en'

function rebrandText(text: string): string {
    return text.replaceAll('Bonjourr', 'LumenTab')
}

function lookupTranslation(dict: Translations | undefined, key: string): string | undefined {
    if (!dict) return undefined
    return (dict[key] as string | undefined) ?? (dict[key.replaceAll('LumenTab', 'Bonjourr')] as string | undefined)
}

export async function setTranslationCache(language: string, local?: Local): Promise<void> {
    const lang = countryCodeToLanguageCode(language)

    if (lang === 'en') {
        storage.local.remove('translations')
        trns = undefined
        currentTrnsLang = 'en'
        return
    }

    const cachedLang = local?.translations?.lang
    const useCache = local && cachedLang === lang

    if (useCache) {
        trns = local.translations
    } else {
        trns = await (await fetch(`../../_locales/${lang}/translations.json`)).json()
        storage.local.set({ translations: trns })
    }

    currentTrnsLang = lang
}

export function traduction(scope: Element | null, lang = 'en'): void {
    const dom = scope ?? document.body
    const tags = dom.querySelectorAll<HTMLElement>('.trn')

    for (const tag of tags) {
        const key = tag.dataset.trnKey ?? tag.textContent?.trim() ?? ''
        tag.dataset.trnKey = key
        const translated = lang === 'en' ? key : (lookupTranslation(trns, key) ?? key)
        tag.textContent = rebrandText(translated)
    }

    if (lang !== 'en') {
        document.documentElement.setAttribute('lang', lang)
        currentTrnsLang = lang
    }
}

export async function toggleTraduction(lang: string): Promise<void> {
    const tags = document.querySelectorAll<HTMLElement>('.trn')
    const toggleDict: { [key: string]: string } = {}
    const currentDict = { ...trns }
    let text: string

    await setTranslationCache(lang)
    const newDict: Translations | undefined = (await storage.local.get('translations')).translations

    // old lang is 'en'
    if (newDict && currentDict?.lang === undefined) {
        for (const key of Object.keys(newDict)) {
            currentDict[key] = key
        }
    }

    // {en: fr} & {en: sv} ==> {fr: sv}
    for (const [key, val] of Object.entries(currentDict)) {
        const nextVal = lang === 'en' ? key : newDict?.[key]
        if (nextVal !== undefined) {
            toggleDict[val] = nextVal
            toggleDict[rebrandText(val)] = nextVal
        }
    }

    for (const tag of tags) {
        const trnKey = tag.dataset.trnKey
        if (trnKey !== undefined) {
            tag.textContent = rebrandText(lang === 'en' ? trnKey : (lookupTranslation(newDict, trnKey) ?? trnKey))
        } else {
            text = tag.textContent ?? ''
            tag.textContent = rebrandText(toggleDict[text] ?? text)
        }
    }

    currentTrnsLang = lang
}

export function getLang(): string {
    return currentTrnsLang
}

export function tradThis(str: string): string {
    return rebrandText(lookupTranslation(trns, str) ?? str)
}

// takes titles, translates them and sets them as aria-labels
export function translateAriaLabels(scope: keyof typeof translationScopes): void {
    for (
        const element of document.querySelectorAll<HTMLElement>(
            `${translationScopes[scope]} [title]`,
        )
    ) {
        const title = element.dataset.originalTitle ?? element.getAttribute('title') ?? ''

        element.dataset.originalTitle = title
        element.setAttribute('title', tradThis(title))
        element.setAttribute('aria-label', tradThis(title))
    }
}

export function countryCodeToLanguageCode(lang: string): string {
    let sanitizedLang = lang

    if (lang.includes('ES')) {
        sanitizedLang = 'es'
    }
    if (lang === 'gr') {
        sanitizedLang = 'el'
    }
    if (lang === 'jp') {
        sanitizedLang = 'ja'
    }
    if (lang === 'cz') {
        sanitizedLang = 'cs'
    }

    sanitizedLang = sanitizedLang.replace('_', '-')

    return sanitizedLang
}

// returns the needed lang code for the site URLs
export function getLangForSite(): string {
    return siteLangs[currentTrnsLang] ?? 'en'
}
