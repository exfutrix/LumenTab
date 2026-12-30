let toastTimer: ReturnType<typeof setTimeout> | undefined

export function showAddonToast(text: string): void {
    let el = document.getElementById('addon-toast')
    if (!el) {
        el = document.createElement('div')
        el.id = 'addon-toast'
        el.setAttribute('role', 'status')
        el.setAttribute('aria-live', 'polite')
        document.body.appendChild(el)
    }
    el.textContent = text
    el.classList.add('is-visible')
    if (toastTimer !== undefined) {
        globalThis.clearTimeout(toastTimer)
    }
    toastTimer = globalThis.setTimeout(() => {
        el?.classList.remove('is-visible')
    }, 2000)
}
