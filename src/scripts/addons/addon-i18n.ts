import { getLang } from '../utils/translations.ts'

export function isAddonZh(): boolean {
    const lang = (getLang() || document.documentElement.lang || navigator.language || 'en').toLowerCase()
    return lang.startsWith('zh') || lang.startsWith('nan-')
}

export function addonText(zh: string, en: string): string {
    return isAddonZh() ? zh : en
}
