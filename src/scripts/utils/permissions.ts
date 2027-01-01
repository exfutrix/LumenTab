import { PLATFORM } from '../defaults.ts'

export type DataCollectionPermission = 'locationInfo' | 'authenticationInfo' | 'websiteActivity'

type FirefoxPermissionsApi = {
    contains?: (query: { data_collection: string[] }) => Promise<boolean>
    request?: (query: { data_collection: string[] }) => Promise<boolean>
}

function getFirefoxPermissionsApi(): FirefoxPermissionsApi | undefined {
    return (globalThis as unknown as {
        browser?: { permissions?: FirefoxPermissionsApi }
    }).browser?.permissions
}

export async function getPermissions(...args: string[]): Promise<boolean> {
    switch (PLATFORM) {
        case 'online': {
            return true
        }

        case 'firefox': {
            return await browser.permissions.request({
                permissions: [...args as browser._manifest.OptionalPermission[]],
            })
        }

        default: {
            return chrome.permissions.request({
                permissions: [...args as chrome.runtime.ManifestPermission[]],
            }) ?? false
        }
    }
}

export async function hasDataCollectionPermission(
    ...types: DataCollectionPermission[]
): Promise<boolean> {
    if (PLATFORM !== 'firefox' || types.length === 0) {
        return true
    }

    const perms = getFirefoxPermissionsApi()
    if (typeof perms?.contains !== 'function') {
        return false
    }

    try {
        return Boolean(await perms.contains({ data_collection: types }))
    } catch {
        return false
    }
}

export async function requestDataCollectionPermission(
    ...types: DataCollectionPermission[]
): Promise<boolean> {
    if (PLATFORM !== 'firefox' || types.length === 0) {
        return true
    }

    if (await hasDataCollectionPermission(...types)) {
        return true
    }

    const perms = getFirefoxPermissionsApi()
    if (typeof perms?.request !== 'function') {
        return false
    }

    try {
        return Boolean(await perms.request({ data_collection: types }))
    } catch {
        return false
    }
}
