import { storage } from '../storage.ts'

type AnyFunction = (...args: never[]) => unknown

type Debounced<F extends AnyFunction> = {
    (...args: Parameters<F>): void
    cancel: () => void
}

export function debounce<F extends AnyFunction>(callback: F, waitFor: number): Debounced<F> {
    let timeout: ReturnType<typeof setTimeout>

    const debounced = (...args: Parameters<F>) => {
        clearTimeout(timeout)
        timeout = setTimeout(() => callback(...args), waitFor)
    }

    debounced.cancel = () => clearTimeout(timeout)

    return debounced
}

let pendingSyncPayload: Record<string, unknown> = {}

const flushEventDebounce = debounce(() => {
    const payload = pendingSyncPayload
    pendingSyncPayload = {}
    if (Object.keys(payload).length > 0) {
        storage.sync.set(payload)
    }
}, 400)

export function mergeEventDebounce(
    current: Record<string, unknown>,
    incoming: Record<string, unknown>,
): Record<string, unknown> {
    return { ...current, ...incoming }
}

export const eventDebounce = Object.assign(
    (value: Record<string, unknown>): void => {
        pendingSyncPayload = mergeEventDebounce(pendingSyncPayload, value)
        flushEventDebounce()
    },
    {
        cancel: (): void => {
            pendingSyncPayload = {}
            flushEventDebounce.cancel()
        },
    },
)
