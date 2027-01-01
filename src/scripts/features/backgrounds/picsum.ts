import type { BackgroundImage } from '../../../types/shared.ts'

export interface CuratedPicsumWallpaper {
    id: number
    author: string
    page: string
}

// Visually curated wide-landscape Unsplash photographs served via Picsum (no API key required).
// Only fetched when the user explicitly enables Online Enhancements in Settings.
export const CURATED_PICSUM_WALLPAPERS: ReadonlyArray<CuratedPicsumWallpaper> = [
    { id: 10, author: 'Paul Jarvis', page: 'https://unsplash.com/photos/6J--NXulQCs' },
    { id: 11, author: 'Paul Jarvis', page: 'https://unsplash.com/photos/Cm7oKel-X2Q' },
    { id: 12, author: 'Paul Jarvis', page: 'https://unsplash.com/photos/I_9ILwtsl_k' },
    { id: 13, author: 'Paul Jarvis', page: 'https://unsplash.com/photos/3MtiSMdnoCo' },
    { id: 14, author: 'Paul Jarvis', page: 'https://unsplash.com/photos/IQ1kOQTJrOQ' },
    { id: 15, author: 'Paul Jarvis', page: 'https://unsplash.com/photos/NYDo21ssGao' },
    { id: 16, author: 'Paul Jarvis', page: 'https://unsplash.com/photos/gkT4FfgHO5o' },
    { id: 17, author: 'Paul Jarvis', page: 'https://unsplash.com/photos/Ven2CV8IJ5A' },
    { id: 28, author: 'Jerry Adney', page: 'https://unsplash.com/photos/_WiFMBRT7Aw' },
    { id: 29, author: 'Go Wild', page: 'https://unsplash.com/photos/V0yAek6BgGk' },
    { id: 33, author: 'Alejandro Escamilla', page: 'https://unsplash.com/photos/LBI7cgq3pbM' },
    { id: 37, author: 'Austin Neill', page: 'https://unsplash.com/photos/erTjj730fMk' },
    { id: 44, author: 'Christopher Sardegna', page: 'https://unsplash.com/photos/R1E6x8U83Ho' },
    { id: 47, author: 'Christopher Sardegna', page: 'https://unsplash.com/photos/uDUiRS8YroY' },
    { id: 51, author: 'Ireneuilia', page: 'https://unsplash.com/photos/knYQ6arClBE' },
    { id: 54, author: 'Nicholas Swanson', page: 'https://unsplash.com/photos/d19by2PLaPc' },
    { id: 56, author: 'Sebastian Muller', page: 'https://unsplash.com/photos/VLdaxYyXJvw' },
    { id: 62, author: 'Daniel Genser', page: 'https://unsplash.com/photos/PzPbh-faPgU' },
    { id: 69, author: 'Alexander Shustov', page: 'https://unsplash.com/photos/SITaCHf7jjg' },
    { id: 70, author: 'Dorothy Lin', page: 'https://unsplash.com/photos/OokBLPrkCNk' },
    { id: 71, author: 'Jon Eckert', page: 'https://unsplash.com/photos/IoIbdFdGCnQ' },
    { id: 74, author: 'Isaak Dury', page: 'https://unsplash.com/photos/YhZbnxqtooM' },
    { id: 81, author: 'Sander Weeteling', page: 'https://unsplash.com/photos/rlxZqmc6D_I' },
    { id: 89, author: 'Vectorbeast', page: 'https://unsplash.com/photos/rsJtMXn3p_c' },
    { id: 92, author: 'Rafael Souza', page: 'https://unsplash.com/photos/QxkBP3A9XmU' },
    { id: 93, author: 'Caroline Sada', page: 'https://unsplash.com/photos/r1XwWjI4PyE' },
    { id: 98, author: 'Laurice Solomon', page: 'https://unsplash.com/photos/ThJIf6Q0b2s' },
    { id: 100, author: 'Tina Rataj', page: 'https://unsplash.com/photos/pwaaqfoMibI' },
    { id: 101, author: 'Christian Bardenhorst', page: 'https://unsplash.com/photos/8lMhzUjD1Wk' },
    { id: 107, author: 'Lukas Schweizer', page: 'https://unsplash.com/photos/9VWOr22LhVI' },
    { id: 109, author: 'Zwaddi', page: 'https://unsplash.com/photos/YvYBOSiBJE8' },
    { id: 110, author: 'Kenneth Thewissen', page: 'https://unsplash.com/photos/D76DklsG-5U' },
    { id: 112, author: 'Zugr', page: 'https://unsplash.com/photos/kmF_Aq8gkp0' },
    { id: 116, author: 'Anton Sulsky', page: 'https://unsplash.com/photos/YcfCXxo7rpc' },
    { id: 120, author: 'Guillaume', page: 'https://unsplash.com/photos/_DA3D5P71qs' },
    { id: 122, author: 'Vadim Sherbakov', page: 'https://unsplash.com/photos/xS_RzdD5CFE' },
    { id: 123, author: 'Mark Doda', page: 'https://unsplash.com/photos/tS9hJOnmKK8' },
    { id: 124, author: 'Anton Sulsky', page: 'https://unsplash.com/photos/fj0tFloTPGQ' },
    { id: 126, author: 'Zugr', page: 'https://unsplash.com/photos/asrWX-lU3RE' },
    { id: 127, author: 'Marcin Czerwinski', page: 'https://unsplash.com/photos/rf-0DQu5M6Y' },
    { id: 128, author: 'Matteo Minelli', page: 'https://unsplash.com/photos/hlnucYOsL-c' },
    { id: 130, author: 'Ryan Jacques', page: 'https://unsplash.com/photos/ywiAen4L4qA' },
    { id: 131, author: 'Charlie Foster', page: 'https://unsplash.com/photos/yPaskTQiNjA' },
    { id: 136, author: 'Marcin Czerwinski', page: 'https://unsplash.com/photos/2wugfiddtXw' },
    { id: 141, author: 'Greg Shield', page: 'https://unsplash.com/photos/v9eNihIWh8k' },
    { id: 142, author: 'Vadim Sherbakov', page: 'https://unsplash.com/photos/KSyemQIWwP8' },
    { id: 144, author: 'Mouly Kumar', page: 'https://unsplash.com/photos/TuOiIpkIea8' },
    { id: 149, author: 'Guillaume', page: 'https://unsplash.com/photos/revxuIor0nY' },
    { id: 153, author: 'Charlie Foster', page: 'https://unsplash.com/photos/xpkmxDGPz0Y' },
    { id: 154, author: 'Christopher Sardegna', page: 'https://unsplash.com/photos/x_jTtMOOMd4' },
    { id: 155, author: 'Christopher Sardegna', page: 'https://unsplash.com/photos/4f7r1LuPYj8' },
    { id: 165, author: 'Linh Nguyen', page: 'https://unsplash.com/photos/xjXz8GKXcTI' },
    { id: 168, author: 'Joeri Römer', page: 'https://unsplash.com/photos/Xne1N4yZuOY' },
    { id: 170, author: 'Noel Lopez', page: 'https://unsplash.com/photos/LbS_k_c3BYA' },
    { id: 172, author: 'Aleksi Tappura', page: 'https://unsplash.com/photos/TQeX8khR54I' },
    { id: 176, author: 'Good Free Photos', page: 'https://unsplash.com/photos/WO4bxwzHRe8' },
    { id: 179, author: 'Angelina Odemchuk', page: 'https://unsplash.com/photos/lp0IFw6YqZg' },
    { id: 182, author: 'Andrea Boldizsar', page: 'https://unsplash.com/photos/BwgKUh9tN84' },
    { id: 184, author: 'Tim de Groot', page: 'https://unsplash.com/photos/yNGQ830uFB4' },
    { id: 185, author: 'Tim de Groot', page: 'https://unsplash.com/photos/M_eB1UjE0do' },
    { id: 186, author: 'Simon Pape', page: 'https://unsplash.com/photos/2kc8bigeqEI' },
    { id: 187, author: 'Andre Koch', page: 'https://unsplash.com/photos/oSf8ePoG9NU' },
    { id: 190, author: 'James Forbes', page: 'https://unsplash.com/photos/jrzvClypPq8' },
    { id: 191, author: 'Alex Talmon', page: 'https://unsplash.com/photos/6iat9p85VnQ' },
    { id: 194, author: 'Aleksi Tappura', page: 'https://unsplash.com/photos/hVOv8me9ue8' },
    { id: 197, author: 'Kholodnitskiy Maksim', page: 'https://unsplash.com/photos/n6TWNDfyPwk' },
    { id: 198, author: 'Sylwia Bartyzel', page: 'https://unsplash.com/photos/FC9mIjVT-Yw' },
    { id: 202, author: 'Glen Carrie', page: 'https://unsplash.com/photos/xlAmGyZE7Zg' },
    { id: 204, author: 'Tiago Gerken', page: 'https://unsplash.com/photos/vCqmY3bfqfo' },
    { id: 206, author: 'Philipp Reiner', page: 'https://unsplash.com/photos/qPJ6eRAMmCM' },
    { id: 213, author: 'Kelly Sikkema', page: 'https://unsplash.com/photos/X7dy114KWs4' },
    { id: 216, author: 'Paul Jarvis', page: 'https://unsplash.com/photos/9702xTENR-M' },
    { id: 217, author: 'Tom Butler', page: 'https://unsplash.com/photos/YOQDokJipFg' },
]

export function toPicsumBackgroundImage(item: CuratedPicsumWallpaper): BackgroundImage {
    const full = `https://picsum.photos/id/${item.id}/1920/1080`
    const small = `https://picsum.photos/id/${item.id}/640/360`
    return {
        format: 'image',
        urls: {
            full,
            small,
        },
        username: item.author,
        page: item.page,
        download: full,
    }
}

export function getCuratedPicsumList(shuffle = true): BackgroundImage[] {
    const copy = [...CURATED_PICSUM_WALLPAPERS]
    if (shuffle) {
        for (let i = copy.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1))
            const tmp = copy[i]
            copy[i] = copy[j]
            copy[j] = tmp
        }
    }
    return copy.map(toPicsumBackgroundImage)
}
