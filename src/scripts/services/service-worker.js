if (globalThis.chrome) {
    if (chrome.storage) {
        chrome.action.onClicked.addListener(() => createNewTab())
        chrome.runtime.onInstalled.addListener(handleInstalled)
        chrome.commands?.onCommand?.addListener(handleCommand)
    }
} else {
    self.addEventListener('activate', updateCache)
    self.addEventListener('fetch', retrieveCache)
}

const CACHE_KEY = '1.0.0'
const API_URLS = ['open-meteo.com', 'jsdelivr.net', 'api.github.com']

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

            const resp = await fetch(event.request)
            if (resp.ok) {
                try {
                    const cache = await caches.open(CACHE_KEY)
                    await cache.put(event.request, resp.clone())
                } catch {
                    // ignore cache quota/unsupported failures
                }
            }

            return resp
        })(),
    )
}
