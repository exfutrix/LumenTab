import { getGeolocation, renderWeatherOfflineHint, requestNewWeather, weatherCacheControl } from './request.ts'
import { geocodeCityOpenMeteo } from './open-meteo.ts'
import { onSettingsLoad } from '../../utils/onsettingsload.ts'
import { displayWeather, handleShowUnit } from './display.ts'
import { isSafeHttpUrl, stringMaxSize } from '../../shared/generic.ts'
import { networkForm } from '../../shared/form.ts'
import { debounce } from '../../utils/debounce.ts'
import { getLang, tradThis } from '../../utils/translations.ts'
import { hasDataCollectionPermission, requestDataCollectionPermission } from '../../utils/permissions.ts'
import { storage } from '../../storage.ts'
import { showAddonToast } from '../../addons/addon-toast.ts'
import { addonText } from '../../addons/addon-i18n.ts'

import type { WeatherUpdate } from './index.ts'
import type { LastWeather } from '../../../types/local.ts'
import type { Weather } from '../../../types/sync.ts'
import { toggleSettingsDropdown } from '../../settings.ts'

const locationForm = networkForm('f_location')
const unitForm = networkForm('f_units')
const geolForm = networkForm('f_geol')
const suggestionsDebounce = debounce(fillLocationSuggestions, 600)
let suggestionSeq = 0

export async function weatherUpdate(update: WeatherUpdate): Promise<void> {
    const { weather, hide } = await storage.sync.get(['weather', 'hide'])
    let lastWeather = (await storage.local.get('lastWeather')).lastWeather

    if (!(weather && hide)) {
        return
    }

    if (isUnits(update.units)) {
        unitForm.load()
        weather.unit = update.units
        try {
            lastWeather = (await requestNewWeather(weather, lastWeather)) ?? lastWeather
            unitForm.accept()
        } catch {
            unitForm.warn(tradThis('Cannot reach weather service'))
            showAddonToast(addonText('暂无法获取天气，请检查网络连接', 'Unable to fetch weather — check connection'))
        }
    }

    if (update.show_unit !== undefined) {
        weather.show_unit = update.show_unit
        handleShowUnit(update.show_unit)
    }

    if (isForecast(update.forecast)) {
        weather.forecast = update.forecast
    }

    if (isTemperature(update.temp)) {
        weather.temperature = update.temp
    }

    if (isMoreinfo(update.moreinfo)) {
        toggleSettingsDropdown('weather_provider', update.moreinfo === 'custom')
        weather.moreinfo = update.moreinfo
    }

    if (update.provider !== undefined) {
        const trimmed = update.provider.trim()
        if (trimmed === '') {
            weather.provider = ''
        } else if (isSafeHttpUrl(trimmed)) {
            weather.provider = trimmed
        } else {
            showAddonToast(
                addonText(
                    '天气详情链接无效，仅支持 http:// 或 https:// 网址',
                    'Invalid weather provider URL — only http:// and https:// are allowed',
                ),
            )
        }
    }

    if (update.unhide) {
        weatherCacheControl(weather, lastWeather)
    }

    if (update.suggestions) {
        updateSuggestions(update.suggestions)
        return
    }

    if (update.city) {
        updateManualLocation(weather, lastWeather)
        return
    }

    if (update.geol) {
        updateGeolocation(update.geol, weather, lastWeather)
        return
    }

    storage.sync.set({ weather })
    onSettingsLoad(() => handleGeolOption(weather))

    if (lastWeather) {
        storage.local.set({ lastWeather })
        displayWeather(weather, lastWeather)
    }
}

async function updateManualLocation(weather: Weather, lastWeather?: LastWeather): Promise<void> {
    suggestionsDebounce.cancel()
    suggestionSeq++

    const iCity = document.getElementById('i_city') as HTMLInputElement
    let city = iCity.value.trim()

    removeLocationSuggestions()

    if (!navigator.onLine) {
        locationForm.warn(tradThis('No internet connection'))
        renderWeatherOfflineHint()
        showAddonToast(addonText('暂无法获取天气，请检查网络连接', 'Unable to fetch weather — check connection'))
        return
    }

    if (city === (weather.city ?? '').trim()) {
        return
    }

    city = stringMaxSize(city, 64)
    if (!(await requestDataCollectionPermission('locationInfo'))) {
        locationForm.warn(tradThis('Permission denied'))
        showAddonToast(
            addonText(
                '未授权位置数据传输，天气保持未设置',
                'Location data permission denied — weather left unset',
            ),
        )
        return
    }
    locationForm.load()

    const currentWeather = { ...weather, city }
    let newWeather: LastWeather | undefined

    try {
        newWeather = await requestNewWeather(currentWeather, lastWeather)
    } catch (error) {
        locationForm.warn(tradThis(error as string))
        renderWeatherOfflineHint()
        showAddonToast(addonText('暂无法获取天气，请检查网络连接', 'Unable to fetch weather — check connection'))
        return
    }

    if (!newWeather) {
        locationForm.warn(tradThis('Cannot reach weather service'))
        renderWeatherOfflineHint()
        showAddonToast(addonText('暂无法获取天气，请检查网络连接', 'Unable to fetch weather — check connection'))
        return
    }

    if (newWeather) {
        weather.city = city ?? 'Paris'
        locationForm.accept('i_city', weather.city)

        storage.sync.set({ weather })
        storage.local.set({ lastWeather: newWeather })

        displayWeather(weather, newWeather)
    }
}

async function updateGeolocation(geol: string, weather: Weather, lastWeather?: LastWeather): Promise<void> {
    geolForm.load()

    if (!isGeolocation(geol)) {
        geolForm.warn('bad geolocation type')
        return
    }

    if (geol !== 'off' && !(await requestDataCollectionPermission('locationInfo'))) {
        const geolSel = document.getElementById('i_geol') as HTMLSelectElement | null
        if (geolSel) {
            geolSel.value = weather.geolocation
        }
        geolForm.warn(tradThis('Permission denied'))
        showAddonToast(
            addonText(
                '未授权位置数据传输，已保留原定位方式',
                'Location data permission denied — kept previous setting',
            ),
        )
        return
    }

    // Don't update if precise geolocation fails
    if (geol === 'precise') {
        if (!(await getGeolocation('precise'))) {
            geolForm.warn('Cannot get precise location')
            const geolSel = document.getElementById('i_geol') as HTMLSelectElement | null
            if (geolSel) {
                geolSel.value = weather.geolocation
            }
            showAddonToast(
                addonText(
                    '无法获取精确定位，已保留原定位方式',
                    'Unable to get precise location — kept previous setting',
                ),
            )
            return
        }
    }

    weather.geolocation = geol
    handleGeolOption(weather)
    storage.sync.set({ weather })

    if (geol === 'off') {
        geolForm.accept()
        return
    }

    try {
        const newWeather = (await requestNewWeather(weather, lastWeather)) ?? lastWeather

        if (newWeather) {
            storage.local.set({ lastWeather: newWeather })
            displayWeather(weather, newWeather)
        }
    } catch {
        geolForm.warn(tradThis('Cannot reach weather service'))
        showAddonToast(addonText('暂无法获取天气，请检查网络连接', 'Unable to fetch weather — check connection'))
    }

    geolForm.accept()
}

export function handleGeolOption(data: Weather): void {
    const iCity = document.querySelector<HTMLInputElement>('#i_city')
    const iGeol = document.querySelector<HTMLInputElement>('#i_geol')

    if (iCity && iGeol) {
        const geol = data?.geolocation === 'precise' ? 'precise' : 'off'
        iGeol.value = geol
        iCity.setAttribute('placeholder', data.city ?? 'Paris')
        document.getElementById('location_options')?.classList.toggle('shown', geol === 'off')
    }
}

// Location suggestions

function updateSuggestions(updateEvent: Event): void {
    const fLocation = document.querySelector<HTMLFormElement>('#f_location')
    const iCity = document.querySelector<HTMLInputElement>('#i_city')
    const event = updateEvent as InputEvent

    if (!(fLocation && iCity)) {
        return
    }

    if (event.data !== undefined) {
        fLocation?.classList.toggle('valid', iCity.value.length > 2)
        removeLocationSuggestions()
        suggestionsDebounce()
    }
}

function removeLocationSuggestions(): void {
    const datalist = document.querySelector<HTMLDataListElement>('#dl_cityfound')
    datalist?.replaceChildren()
}

async function fillLocationSuggestions(): Promise<void> {
    const dlCityfound = document.querySelector<HTMLDataListElement>('#dl_cityfound')
    const iCity = document.getElementById('i_city') as HTMLInputElement
    const city = iCity.value

    if (city.trim().length < 2) {
        removeLocationSuggestions()
        return
    }

    if (!(await hasDataCollectionPermission('locationInfo'))) {
        return
    }

    const seq = ++suggestionSeq
    try {
        const results = await geocodeCityOpenMeteo(city, getLang())
        if (seq !== suggestionSeq) {
            return
        }
        removeLocationSuggestions()

        for (const { detail } of results) {
            const option = document.createElement('option')
            option.value = detail
            option.textContent = detail
            dlCityfound?.appendChild(option)
        }
    } catch (_error) {
        // ...
    }
}

// Type check

function isUnits(str = ''): str is Weather['unit'] {
    const units: Weather['unit'][] = ['metric', 'imperial']
    return units.includes(str as Weather['unit'])
}

function isForecast(str = ''): str is Weather['forecast'] {
    const forecasts: Weather['forecast'][] = ['auto', 'always', 'never']
    return forecasts.includes(str as Weather['forecast'])
}

function isMoreinfo(str = ''): str is Weather['moreinfo'] {
    const moreinfos: Weather['moreinfo'][] = ['none', 'msnw', 'yhw', 'windy', 'accu', 'custom']
    return moreinfos.includes(str as Weather['moreinfo'])
}

function isTemperature(str = ''): str is Weather['temperature'] {
    const temps: Weather['temperature'][] = ['actual', 'feelslike', 'both']
    return temps.includes(str as Weather['temperature'])
}

function isGeolocation(str = ''): str is Weather['geolocation'] {
    const geol: Weather['geolocation'][] = ['precise', 'off']
    return geol.includes(str as Weather['geolocation'])
}
