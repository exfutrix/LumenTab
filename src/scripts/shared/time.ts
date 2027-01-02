import { BROWSER } from '../defaults.ts'

interface Suntime {
    sunrise: number
    sunset: number
    dusk: number
}

let sunrise = 390
let sunset = 1110
let dusk = 60

let userSetDate: Date

export function userDate(timezone?: string): Date {
    // // for promotion screenshots
    // return new Date('2018-06-04, 09:41:00')

    const hasSetDate = !timezone && userSetDate
    const isAuto = !timezone || timezone === 'auto'
    let date = new Date()

    if (hasSetDate) {
        return userSetDate
    }

    if (isAuto) {
        return date
    }

    /**
     * AST & CST timezones seems to only work on chrome
     * Do these timezones switch to daylight savings ?
     * If yes, this fix below is wrong
     */
    if (BROWSER === 'firefox') {
        if (timezone === 'CST') {
            timezone = '-06:00'
        }
        if (timezone === 'AST') {
            timezone = '-03:00'
        }
    }

    try {
        const intl = new Intl.DateTimeFormat('en', {
            timeZone: timezone,
            dateStyle: 'medium',
            timeStyle: 'medium',
        })

        date = new Date(intl.format(date))
    } catch (e) {
        console.warn(e)
        console.info('Your timezone is not valid')
    }

    return date
}

export function setUserDate(timezone: string): void {
    userSetDate = userDate(timezone)
}

export function daylightPeriod(time?: number): 'morning' | 'noon' | 'evening' | 'night' {
    const mins = minutator(time ? new Date(time) : new Date())
    const morningStart = Math.max(0, sunrise - 60)
    const morningEnd = Math.min(sunrise + 210, Math.floor((sunrise + sunset) / 2))
    const eveningStart = Math.max(sunset - 90, morningEnd)
    const eveningEnd = Math.min(1440, sunset + 90)

    if (mins < morningStart || mins >= eveningEnd) {
        return 'night'
    }
    if (mins < morningEnd) {
        return 'morning'
    }
    if (mins < eveningStart) {
        return 'noon'
    }
    return 'evening'
}

export function suntime(rise?: number, set?: number): Suntime {
    if (rise && set) {
        sunrise = minutator(new Date(rise))
        sunset = minutator(new Date(set))
    }

    // This calculates an approximate time between sunset and dusk
    // 16h sunset -> 40min dusk time
    // 21h sunset -> 1h10min dusk time
    const minutesInADay = 60 * 24
    const maxTimeToDusk = 100
    dusk = maxTimeToDusk - (minutesInADay - sunset) / 8

    return {
        sunrise,
        sunset,
        dusk,
    }
}

export function needsChange(every: string, last: number): boolean {
    const nowDate = userDate()
    const lastDate = last !== undefined ? new Date(last) : nowDate
    const changed = {
        date: nowDate.getDate() !== lastDate.getDate(),
        hour: nowDate.getHours() !== lastDate.getHours(),
    }

    switch (every) {
        case 'day':
            return changed.date

        case 'hour':
            return changed.date || changed.hour

        case 'tabs':
            return true

        case 'pause':
            return last === 0

        case 'period': {
            return last === 0 ? true : daylightPeriod() !== daylightPeriod(+lastDate)
        }

        default:
            return false
    }
}

export function minutator(date: Date): number {
    return date.getHours() * 60 + date.getMinutes()
}
