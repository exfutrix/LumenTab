import { isSafeHttpUrl } from '../../shared/generic.ts'
import { minutator, suntime, userDate } from '../../shared/time.ts'
import { getLang, tradThis } from '../../utils/translations.ts'
import { getSunsetHour } from './index.ts'
import { mapWmoCodeToWeather } from './open-meteo.ts'

import type { LastWeather } from '../../../types/local.ts'
import type { Weather } from '../../../types/sync.ts'

let weatherFirstStart = true

const WEATHER_ZH_MAP: Record<string, string> = {
    'clear': '晴',
    'clear sky': '晴',
    'sunny': '晴',
    'fair': '晴',
    'mostly clear': '大部晴朗',
    'mainly clear': '大部晴朗',
    'mostly sunny': '大部晴朗',
    'partly cloudy': '多云',
    'few clouds': '多云',
    'scattered clouds': '多云',
    'partly sunny': '多云',
    'intermittent clouds': '多云',
    'mostly cloudy': '大部多云',
    'broken clouds': '多云',
    'cloudy': '多云',
    'overcast': '阴',
    'overcast clouds': '阴',
    'dreary': '阴',
    'mist': '薄雾',
    'fog': '雾',
    'freezing fog': '雾',
    'depositing rime fog': '雾',
    'haze': '霾',
    'hazy sunshine': '霾',
    'hazy moonlight': '霾',
    'smoke': '霾',
    'dust': '沙尘',
    'sand': '沙尘',
    'sandstorm': '沙尘',
    'drizzle': '毛毛雨',
    'light drizzle': '毛毛雨',
    'dense drizzle': '浓毛毛雨',
    'heavy drizzle': '浓毛毛雨',
    'freezing drizzle': '冻毛毛雨',
    'light freezing drizzle': '冻毛毛雨',
    'dense freezing drizzle': '冻毛毛雨',
    'light rain': '小雨',
    'slight rain': '小雨',
    'light intensity drizzle': '小雨',
    'light intensity rain': '小雨',
    'moderate rain': '中雨',
    'rain': '雨',
    'showers': '阵雨',
    'rain showers': '阵雨',
    'moderate rain showers': '阵雨',
    'light rain showers': '小阵雨',
    'slight rain showers': '小阵雨',
    'light shower rain': '小阵雨',
    'heavy rain': '大雨',
    'very heavy rain': '大雨',
    'extreme rain': '大雨',
    'heavy intensity rain': '大雨',
    'heavy rain showers': '强阵雨',
    'violent rain showers': '强阵雨',
    'heavy shower rain': '强阵雨',
    'freezing rain': '冻雨',
    'light freezing rain': '冻雨',
    'heavy freezing rain': '冻雨',
    'light snow': '小雪',
    'slight snow': '小雪',
    'slight snow fall': '小雪',
    'light snow showers': '小雪',
    'slight snow showers': '小雪',
    'flurries': '小雪',
    'moderate snow': '中雪',
    'moderate snow fall': '中雪',
    'snow': '雪',
    'snow fall': '雪',
    'snow showers': '雪',
    'heavy snow': '大雪',
    'heavy snow fall': '大雪',
    'heavy snow showers': '大雪',
    'blizzard': '大雪',
    'sleet': '雨夹雪',
    'rain and snow': '雨夹雪',
    'light rain and snow': '雨夹雪',
    'mixed rain and snow': '雨夹雪',
    'snow grains': '冰雹',
    'ice pellets': '冰雹',
    'hail': '冰雹',
    'thunderstorm': '雷暴',
    'thunderstorms': '雷暴',
    't-storms': '雷暴',
    'thunderstorm with light rain': '雷阵雨',
    'thunderstorm with rain': '雷阵雨',
    'thunderstorm with heavy rain': '雷阵雨',
    'thunderstorm with slight hail': '雷暴冰雹',
    'thunderstorm with heavy hail': '雷暴冰雹',
    'windy': '大风',
    'breezy': '大风',
}

const WEATHER_ZH_KEYWORDS: ReadonlyArray<[RegExp, string]> = [
    [/thunderstorm/, '雷暴'],
    [/sleet/, '雨夹雪'],
    [/hail/, '冰雹'],
    [/snow/, '雪'],
    [/freezing rain/, '冻雨'],
    [/drizzle/, '毛毛雨'],
    [/shower/, '阵雨'],
    [/rain/, '雨'],
    [/fog|mist/, '雾'],
    [/haze/, '霾'],
    [/overcast/, '阴'],
    [/cloud/, '多云'],
    [/clear|sun/, '晴'],
    [/wind/, '大风'],
]

export function localizeWeatherDescription(description: string, lang: string): string {
    const trimmed = description.trim()
    if (!trimmed) {
        return ''
    }

    if (lang.toLowerCase().startsWith('zh') && /^[\x20-\x7E]+$/.test(trimmed)) {
        const key = trimmed.toLowerCase().replace(/\s+/g, ' ')
        const exact = WEATHER_ZH_MAP[key]
        if (exact) {
            return exact
        }
        for (const [pattern, label] of WEATHER_ZH_KEYWORDS) {
            if (pattern.test(key)) {
                return label
            }
        }
    }

    return trimmed[0].toUpperCase() + trimmed.slice(1)
}

export interface WeatherCompactParts {
    actualTemp: string
    desc: string
    showFeels: boolean
    feelsLabel: string
    feelsTemp: string
    forecastLabel: string
    forecastTemp: string
}

export function formatWeatherCompactParts(params: {
    description: string
    temp: number
    feelsLike: number
    forecastedHigh: number
    temperatureMode: Weather['temperature']
    forecastDay: 'today' | 'tomorrow'
    lang: string
}): WeatherCompactParts {
    const actual = Math.floor(params.temp)
    const feels = Math.floor(params.feelsLike)
    const high = Math.round(params.forecastedHigh)
    const langLower = params.lang.toLowerCase()
    const isZh = langLower.startsWith('zh')
    const isJa = langLower.startsWith('ja')
    const desc = localizeWeatherDescription(params.description, params.lang)
    const showFeels = params.temperatureMode === 'feelslike' || params.temperatureMode === 'both'
    const feelsLabel = showFeels ? (isZh || isJa ? '体感 ' : 'Feels like ') : ''
    const feelsTemp = showFeels ? `${feels}°` : ''
    const forecastLabel = isZh || isJa
        ? (params.forecastDay === 'tomorrow' ? '明日最高 ' : '最高 ')
        : (params.forecastDay === 'tomorrow' ? 'Tomorrow high ' : 'High ')

    return {
        actualTemp: `${actual}°`,
        desc,
        showFeels,
        feelsLabel,
        feelsTemp,
        forecastLabel,
        forecastTemp: `${high}°`,
    }
}

export function displayWeather(data: Weather, lastWeather: LastWeather): void {
    const lang = getLang()
    const currentDesc = document.getElementById('current-desc')
    const currentTemp = document.getElementById('current-temp')
    const tempContainer = document.getElementById('tempContainer')
    const dotContainer = document.getElementById('dotContainer')
    const weatherdom = document.getElementById('weather')
    const unit = data.unit
    const unitSymbol = getUnitSymbol(unit)
    if (lastWeather.sunrise > 0 && lastWeather.sunset > 0) {
        suntime(lastWeather.sunrise, lastWeather.sunset)
    }

    const date = userDate()
    const forecastDay: 'today' | 'tomorrow' = date.getHours() > getSunsetHour() ? 'tomorrow' : 'today'
    const rawDescription = typeof lastWeather.weather_code === 'number'
        ? mapWmoCodeToWeather(lastWeather.weather_code, lang).description
        : (lastWeather.description ?? '')
    const parts = formatWeatherCompactParts({
        description: rawDescription,
        temp: lastWeather.temp,
        feelsLike: lastWeather.feels_like,
        forecastedHigh: lastWeather.forecasted_high,
        temperatureMode: data.temperature,
        forecastDay,
        lang,
    })

    weatherdom?.classList.remove('is-offline', 'is-needs-city')
    if (weatherdom) {
        weatherdom.style.removeProperty('cursor')
    }

    const handleDescription = () => {
        if (currentDesc && currentTemp && dotContainer && tempContainer) {
            currentDesc.textContent = parts.desc

            currentTemp.querySelector<HTMLElement>('#current-a')?.replaceChildren('')
            currentTemp.querySelector<HTMLElement>('#current-temp-a .temp-value')?.replaceChildren(parts.actualTemp)
            currentTemp.querySelector<HTMLElement>('#current-temp-a .temp-unit')?.replaceChildren(unitSymbol)

            // feels like (shown when temperature mode is 'feelslike' or 'both')
            currentTemp.querySelector<HTMLElement>('#current-b')?.replaceChildren(parts.feelsLabel)
            currentTemp.querySelector<HTMLElement>('#current-temp-b .temp-value')?.replaceChildren(parts.feelsTemp)
            currentTemp.querySelector<HTMLElement>('#current-temp-b .temp-unit')?.replaceChildren(
                parts.showFeels ? unitSymbol : '',
            )

            dotContainer.textContent = ''

            // for icon temp
            tempContainer.querySelector<HTMLElement>('.temp-value')?.replaceChildren(parts.actualTemp)
            tempContainer.querySelector<HTMLElement>('.temp-unit')?.replaceChildren(unitSymbol)
        }
    }

    const handleWidget = () => {
        const condition = lastWeather.icon_id

        if (!tempContainer) {
            return
        }

        const now = minutator(date)
        const { sunrise, sunset, dusk } = suntime()
        const daytime = now < sunrise || now > sunset + dusk ? 'night' : 'day'

        const iconName = `weather-${daytime}-${condition}`

        const svg = document.querySelector<SVGSVGElement>('.weather-icon')
        const useEl = svg?.querySelector('use')

        if (svg && useEl) {
            svg.id = iconName
            useEl.href.baseVal = `src/assets/interface/weather-sprites.svg#${iconName}`
        }
    }

    const handleForecastData = () => {
        const forecastdom = document.getElementById('forecast')

        if (forecastdom) {
            forecastdom.querySelector<HTMLElement>('#forecast-a')?.replaceChildren(parts.forecastLabel)
            forecastdom.querySelector<HTMLElement>('.temp-value')?.replaceChildren(parts.forecastTemp)
            forecastdom.querySelector<HTMLElement>('.temp-unit')?.replaceChildren(unitSymbol)
            forecastdom.querySelector<HTMLElement>('#forecast-b')?.replaceChildren('')
        }
    }

    const handleMoreInfo = () => {
        const noDetails = !data.moreinfo || data.moreinfo === 'none'
        const emptyCustom = data.moreinfo === 'custom' && !data.provider

        if (noDetails || emptyCustom) {
            weatherdom?.removeAttribute('href')
            return
        }

        const urLs = {
            accu: lastWeather.link ?? 'https://www.accuweather.com/',
            msnw: tradThis('https://www.msn.com/en-xl/weather/forecast/'),
            yhw: 'https://www.yahoo.com/news/weather/',
            windy: 'https://www.windy.com/',
            custom: data.provider ?? '',
        }

        if ((data.moreinfo || '') in urLs) {
            const href = urLs[data.moreinfo as keyof typeof urLs]
            if (isSafeHttpUrl(href)) {
                weatherdom?.setAttribute('href', href)
            } else {
                weatherdom?.removeAttribute('href')
            }
        }
    }

    handleForecastDisplay(data.forecast)
    handleWidget()
    handleMoreInfo()
    handleDescription()
    handleForecastData()
    handleShowUnit(data.show_unit)

    if (weatherFirstStart) {
        weatherFirstStart = false
        weatherdom?.classList.remove('wait')
        setTimeout(() => weatherdom?.classList.remove('init'), 900)
    }
}

// potential flaw: forecast timing is based on computer date instead of userDate()
export function handleForecastDisplay(forecast: string): void {
    // // forces forecast for debugging
    // return

    const date = userDate()
    const morningOrLateDay = date.getHours() < 12 || date.getHours() > getSunsetHour()
    const isTimeForForecast = forecast === 'auto' ? morningOrLateDay : forecast === 'always'

    document.querySelector('#forecast')?.classList.toggle('shown', isTimeForForecast)
}

export function handleShowUnit(show_unit = false): void {
    document.querySelector('#weather')?.setAttribute('data-show-unit', String(show_unit))
}

function getUnitSymbol(unit: string): string {
    return unit === 'imperial' ? 'F' : 'C'
}
