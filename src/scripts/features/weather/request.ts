import { displayWeather, handleForecastDisplay } from './display.ts'
import { fetchOpenMeteoForecast, geocodeCityOpenMeteo } from './open-meteo.ts'
import { getLang } from '../../utils/translations.ts'
import { handleGeolOption } from './settings.ts'
import { hasDataCollectionPermission } from '../../utils/permissions.ts'
import { storage } from '../../storage.ts'
import { addonText } from '../../addons/addon-i18n.ts'

import type { LastWeather } from '../../../types/local.ts'
import type { Weather } from '../../../types/sync.ts'
import type { Coords } from './index.ts'

export function renderWeatherOfflineHint(needsCity = false): void {
    const weatherdom = document.getElementById('weather')
    const currentDesc = document.getElementById('current-desc')
    const current = document.getElementById('current')
    const target = currentDesc ?? current
    const canReplace = !current?.textContent?.trim() ||
        weatherdom?.classList.contains('is-offline') ||
        weatherdom?.classList.contains('is-needs-city')
    if (target && canReplace) {
        if (needsCity && navigator.onLine) {
            target.textContent = addonText('点击设置天气城市', 'Set weather city')
            if (weatherdom && !weatherdom.dataset.cityPromptBound) {
                weatherdom.dataset.cityPromptBound = 'true'
                weatherdom.style.cursor = 'pointer'
                weatherdom.addEventListener('click', () => {
                    if (weatherdom.classList.contains('is-needs-city')) {
                        document.dispatchEvent(
                            new CustomEvent('toggle-settings', { detail: { scrollTo: '#main_title' } }),
                        )
                    }
                })
            }
            weatherdom?.classList.add('is-needs-city')
            weatherdom?.classList.remove('is-offline', 'wait', 'init')
        } else {
            target.textContent = addonText('天气暂不可用', 'Weather unavailable')
            weatherdom?.classList.add('is-offline')
            weatherdom?.classList.remove('is-needs-city', 'wait', 'init')
        }
    }
}

export async function weatherCacheControl(data: Weather, lastWeather?: LastWeather): Promise<void> {
    handleForecastDisplay(data.forecast)

    if (!lastWeather) {
        firstStartWeather(data)
        return
    }

    const now = Date.now()
    const last = lastWeather?.timestamp ?? 0
    const isAnHourLater = now > last + 3600000

    if (navigator.onLine && isAnHourLater) {
        try {
            const newWeather = await requestNewWeather(data, lastWeather)

            if (newWeather) {
                storage.local.set({ lastWeather: newWeather })
                displayWeather(data, newWeather)
                return
            }
        } catch {
            // Fall back to cached weather when offline or unreachable
        }
    }

    displayWeather(data, lastWeather)
}

export async function requestNewWeather(data: Weather, lastWeather?: LastWeather): Promise<LastWeather | undefined> {
    if (!navigator.onLine) {
        return lastWeather
    }

    if (!(await hasDataCollectionPermission('locationInfo'))) {
        return undefined
    }

    const lang = getLang()
    const coords = await getGeolocation(data.geolocation)

    if (coords?.lat && coords?.lon) {
        return await fetchOpenMeteoForecast(coords.lat, coords.lon, data.unit, lang, {
            city: data.city,
            ccode: lastWeather?.approximation?.ccode,
        })
    }

    const requestedCity = (data.city ?? '').trim()
    if (requestedCity) {
        if (
            lastWeather?.approximation?.city === requestedCity &&
            typeof lastWeather.approximation.lat === 'number' &&
            typeof lastWeather.approximation.lon === 'number'
        ) {
            return await fetchOpenMeteoForecast(
                lastWeather.approximation.lat,
                lastWeather.approximation.lon,
                data.unit,
                lang,
                { city: requestedCity, ccode: lastWeather.approximation.ccode },
            )
        }

        const matches = await geocodeCityOpenMeteo(requestedCity, lang)
        const best = matches[0]
        if (!best) {
            throw new Error(`City not found: ${requestedCity}`)
        }
        return await fetchOpenMeteoForecast(best.lat, best.lon, data.unit, lang, {
            city: requestedCity,
            ccode: best.country,
        })
    }

    if (
        typeof lastWeather?.approximation?.lat === 'number' &&
        typeof lastWeather?.approximation?.lon === 'number'
    ) {
        return await fetchOpenMeteoForecast(
            lastWeather.approximation.lat,
            lastWeather.approximation.lon,
            data.unit,
            lang,
            { city: lastWeather.approximation.city, ccode: lastWeather.approximation.ccode },
        )
    }

    // Privacy-first: do not make any IP-geolocating request before the user picks a city or grants GPS.
    return undefined
}

async function firstStartWeather(data: Weather): Promise<void> {
    let currentWeather: LastWeather | undefined
    try {
        currentWeather = await requestNewWeather(data)
    } catch {
        currentWeather = undefined
    }

    if (currentWeather) {
        if (!data.city && currentWeather.approximation?.city) {
            data.city = currentWeather.approximation.city
        }
        const weatherdom = document.getElementById('weather')
        weatherdom?.classList.remove('is-needs-city', 'is-offline')
        if (weatherdom) weatherdom.style.removeProperty('cursor')

        storage.sync.set({ weather: data })
        storage.local.set({ lastWeather: currentWeather })

        displayWeather(data, currentWeather)
        setTimeout(() => handleGeolOption(data), 400)
    } else {
        const needsCity = navigator.onLine && !data.city?.trim() && data.geolocation !== 'precise'
        renderWeatherOfflineHint(needsCity)
    }
}

export async function getGeolocation(type: Weather['geolocation']): Promise<Coords | undefined> {
    //
    const location = { lat: 0, lon: 0 }

    if (type === 'precise') {
        await new Promise((resolve) =>
            navigator.geolocation.getCurrentPosition(
                (geo) => {
                    location.lat = geo.coords.latitude
                    location.lon = geo.coords.longitude
                    resolve(true)
                },
                () => {
                    resolve(false)
                },
            )
        )
    }

    return location.lat !== 0 && location.lon !== 0 ? location : undefined
}
