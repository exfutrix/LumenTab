import { suntime } from '../../shared/time.ts'

import type { WeatherConditions } from '../../../types/shared.ts'
import type { LastWeather } from '../../../types/local.ts'

export interface OpenMeteoGeoResult {
    name: string
    detail: string
    country: string
    lat: number
    lon: number
}

interface OpenMeteoGeocodingItem {
    name?: string
    admin1?: string
    country?: string
    country_code?: string
    latitude?: number
    longitude?: number
}

interface OpenMeteoForecastJson {
    current?: {
        temperature_2m?: number
        apparent_temperature?: number
        weather_code?: number
        is_day?: number
    }
    utc_offset_seconds?: number
    daily?: {
        time?: string[]
        temperature_2m_max?: number[]
        sunrise?: string[]
        sunset?: string[]
    }
}

export function mapWmoCodeToWeather(
    code: number,
    lang: string,
): { icon: WeatherConditions; description: string } {
    const isZh = lang.toLowerCase().startsWith('zh')

    if (code === 0) {
        return { icon: 'clearsky', description: isZh ? '晴' : 'Clear' }
    }
    if (code === 1 || code === 2) {
        return { icon: 'fewclouds', description: isZh ? '多云' : 'Partly cloudy' }
    }
    if (code === 3) {
        return { icon: 'overcastclouds', description: isZh ? '阴' : 'Overcast' }
    }
    if (code === 45 || code === 48) {
        return { icon: 'mist', description: isZh ? '雾' : 'Fog' }
    }
    if (code >= 51 && code <= 57) {
        return { icon: 'lightrain', description: isZh ? '毛毛雨' : 'Drizzle' }
    }
    if (code === 61 || code === 63 || code === 80) {
        return { icon: 'lightrain', description: isZh ? '小雨' : 'Light rain' }
    }
    if (code === 65 || code === 66 || code === 67 || code === 81 || code === 82) {
        return { icon: 'rain', description: isZh ? '雨' : 'Rain' }
    }
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
        return { icon: 'snow', description: isZh ? '雪' : 'Snow' }
    }
    if (code === 95 || code === 96 || code === 99) {
        return { icon: 'thunderstorm', description: isZh ? '雷暴' : 'Thunderstorm' }
    }

    return { icon: 'brokenclouds', description: isZh ? '多云' : 'Cloudy' }
}

const GEO_QUERY_CACHE_MAX = 30
const GEO_MATCH_CACHE_MAX = 100
const recentGeoByQuery = new Map<string, OpenMeteoGeoResult[]>()
const recentGeoByMatch = new Map<string, OpenMeteoGeoResult>()
const inflightGeoByQuery = new Map<string, Promise<OpenMeteoGeoResult[]>>()

export function clearGeocodeCache(): void {
    recentGeoByQuery.clear()
    recentGeoByMatch.clear()
    inflightGeoByQuery.clear()
}

export async function geocodeCityOpenMeteo(
    city: string,
    lang: string,
): Promise<OpenMeteoGeoResult[]> {
    const trimmed = city.trim()
    if (!trimmed || !navigator.onLine) {
        return []
    }

    const apiLang = lang.toLowerCase().startsWith('zh') ? 'zh' : 'en'
    const key = `${apiLang}:${trimmed.toLowerCase()}`
    const cachedQuery = recentGeoByQuery.get(key)
    if (cachedQuery && cachedQuery.length > 0) {
        return cachedQuery.map((item) => ({ ...item }))
    }
    const cachedMatch = recentGeoByMatch.get(key)
    if (cachedMatch) {
        return [{ ...cachedMatch }]
    }
    const inflight = inflightGeoByQuery.get(key)
    if (inflight) {
        const shared = await inflight
        return shared.map((item) => ({ ...item }))
    }

    const url = new URL('https://geocoding-api.open-meteo.com/v1/search')
    url.searchParams.set('name', trimmed)
    url.searchParams.set('count', '5')
    url.searchParams.set('language', apiLang)
    url.searchParams.set('format', 'json')

    const reqPromise = (async (): Promise<OpenMeteoGeoResult[]> => {
        const resp = await fetch(url)
        if (!resp.ok) {
            return []
        }

        const json = await resp.json() as { results?: OpenMeteoGeocodingItem[] }
        const items = Array.isArray(json?.results) ? json.results : []

        const mapped = items
            .filter((item) => typeof item.latitude === 'number' && typeof item.longitude === 'number' && item.name)
            .map((item) => {
                const name = item.name ?? trimmed
                const parts = [name]
                if (item.admin1 && item.admin1 !== name) parts.push(item.admin1)
                if (item.country) parts.push(item.country)
                return {
                    name,
                    detail: parts.join(', '),
                    country: item.country_code ?? item.country ?? '',
                    lat: item.latitude as number,
                    lon: item.longitude as number,
                }
            })

        if (mapped.length > 0) {
            if (recentGeoByQuery.size >= GEO_QUERY_CACHE_MAX) {
                const oldest = recentGeoByQuery.keys().next().value
                if (oldest !== undefined) recentGeoByQuery.delete(oldest)
            }
            recentGeoByQuery.set(key, mapped)

            for (const item of mapped) {
                const detailKey = `${apiLang}:${item.detail.toLowerCase()}`
                const nameKey = `${apiLang}:${item.name.toLowerCase()}`
                if (!recentGeoByMatch.has(detailKey)) {
                    if (recentGeoByMatch.size >= GEO_MATCH_CACHE_MAX) {
                        const oldest = recentGeoByMatch.keys().next().value
                        if (oldest !== undefined) recentGeoByMatch.delete(oldest)
                    }
                    recentGeoByMatch.set(detailKey, item)
                }
                if (!recentGeoByMatch.has(nameKey)) {
                    if (recentGeoByMatch.size >= GEO_MATCH_CACHE_MAX) {
                        const oldest = recentGeoByMatch.keys().next().value
                        if (oldest !== undefined) recentGeoByMatch.delete(oldest)
                    }
                    recentGeoByMatch.set(nameKey, item)
                }
            }
        }

        return mapped
    })()

    inflightGeoByQuery.set(key, reqPromise)
    try {
        const result = await reqPromise
        return result.map((item) => ({ ...item }))
    } finally {
        inflightGeoByQuery.delete(key)
    }
}

export async function fetchOpenMeteoForecast(
    lat: number,
    lon: number,
    unit: 'metric' | 'imperial',
    lang: string,
    cityMeta?: { city?: string; ccode?: string },
): Promise<LastWeather> {
    const url = new URL('https://api.open-meteo.com/v1/forecast')
    url.searchParams.set('latitude', lat.toFixed(4))
    url.searchParams.set('longitude', lon.toFixed(4))
    url.searchParams.set('current', 'temperature_2m,apparent_temperature,weather_code,is_day')
    url.searchParams.set('daily', 'temperature_2m_max,sunrise,sunset')
    url.searchParams.set('temperature_unit', unit === 'metric' ? 'celsius' : 'fahrenheit')
    url.searchParams.set('timezone', 'auto')
    url.searchParams.set('forecast_days', '2')

    const response = await fetch(url)
    if (!response.ok) {
        throw new Error(`Open-Meteo HTTP ${response.status}`)
    }

    const json = await response.json() as OpenMeteoForecastJson
    const temp = typeof json.current?.temperature_2m === 'number' ? json.current.temperature_2m : 0
    const feels = typeof json.current?.apparent_temperature === 'number' ? json.current.apparent_temperature : temp
    const code = typeof json.current?.weather_code === 'number' ? json.current.weather_code : 0
    const { icon, description } = mapWmoCodeToWeather(code, lang)

    const highs = json.daily?.temperature_2m_max ?? []
    const times = json.daily?.time ?? []
    const nowHour = new Date().getHours()
    const pickTomorrow = nowHour >= 20 && highs.length > 1
    const highIdx = pickTomorrow ? 1 : 0
    const forecastedHigh = typeof highs[highIdx] === 'number' ? highs[highIdx] : temp
    const forecastedTimestamp = times[highIdx] ? new Date(times[highIdx]).getTime() : Date.now()

    const sunriseRaw = json.daily?.sunrise?.[0]
    const sunsetRaw = json.daily?.sunset?.[0]
    // Open-Meteo returns city-local wall time without zone; convert to real instants
    // so day/night is judged against the viewer's clock, not misread as browser-local time.
    const offsetMs = (json.utc_offset_seconds ?? 0) * 1000
    const toInstant = (raw?: string) => {
        const ms = raw ? Date.parse(`${raw}:00Z`) - offsetMs : 0
        return Number.isFinite(ms) ? ms : 0
    }
    const sunrise = toInstant(sunriseRaw)
    const sunset = toInstant(sunsetRaw)
    if (sunrise > 0 && sunset > 0) {
        suntime(sunrise, sunset)
    }

    return {
        timestamp: Date.now(),
        forecasted_timestamp: forecastedTimestamp,
        forecasted_high: forecastedHigh,
        description,
        feels_like: feels,
        icon_id: icon,
        weather_code: code,
        sunrise,
        sunset,
        temp,
        link: '',
        approximation: {
            ccode: cityMeta?.ccode,
            city: cityMeta?.city,
            lat,
            lon,
        },
    }
}
