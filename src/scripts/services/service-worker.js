if (globalThis.chrome) {
    if (chrome.storage) {
        chrome.action.onClicked.addListener(() => createNewTab())
        chrome.runtime.onInstalled.addListener(handleInstalled)
        chrome.commands?.onCommand?.addListener(handleCommand)
        chrome.runtime.setUninstallURL('https://bonjourr.fr/goodbye')
    }
} else {
    self.addEventListener('activate', updateCache)
    self.addEventListener('fetch', retrieveCache)
}

const CACHE_KEY = '22.4.0'
const API_URLS = ['unsplash.com', 'jsdelivr.net', 'api.bonjourr']

// Web Extension

function createNewTab(path = 'index.html') {
    const url = chrome.runtime.getURL(path)
    chrome.tabs.create({ url })
}

function handleCommand(command) {
    if (command === 'open-spotlight-tab') {
        createNewTab('index.html?ready=1')
    }
}

function handleInstalled(details) {
    if (details.reason === 'install') {
        createNewTab()
    }
}

// Progressive Web App

async function updateCache() {
    const keys = await caches.keys()

    for (const key of keys) {
        if (CACHE_KEY !== key) {
            await caches.delete(key)
        }
    }
}

function retrieveCache(event) {
    const url = event.request.url
    const isApi = API_URLS.some((api) => url.includes(api))

    event.respondWith(
        (async () => {
            if (isApi) {
                return fetch(event.request)
            }

            const cachedResponse = await caches.match(event.request)

            if (cachedResponse) {
                return cachedResponse
            }

            const cache = await caches.open(CACHE_KEY)
            cache.add(event.request.url)

            return fetch(event.request)
        })(),
    )
}
