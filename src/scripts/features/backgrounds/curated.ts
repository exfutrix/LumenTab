import { type DaylightSlot, normalizeDaylightSlot } from './builtin.ts'
import type { BackgroundImage } from '../../../types/shared.ts'

export interface CuratedWallpaper {
    id: string
    period: DaylightSlot
    author: string
    page: string
    full: string
    small: string
    color: string
}

// Visually audited minimalist landscape photographs from Wikimedia Commons Featured/Quality Pictures.
// Only fetched when the user explicitly enables Online Enhancements in Settings.
export const CURATED_DAYLIGHT_WALLPAPERS: ReadonlyArray<CuratedWallpaper> = [
    {
        id: 'wm-71892597',
        period: 'morning',
        author: 'Pudelek',
        page: 'https://commons.wikimedia.org/wiki/File%3ASunrise_in_Pieniny%2C_Poland_02.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/5/50/Sunrise_in_Pieniny%2C_Poland_02.jpg/1920px-Sunrise_in_Pieniny%2C_Poland_02.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/5/50/Sunrise_in_Pieniny%2C_Poland_02.jpg/960px-Sunrise_in_Pieniny%2C_Poland_02.jpg',
        color: '#5a5a5f',
    },
    {
        id: 'wm-40162613',
        period: 'morning',
        author: 'Q-lieb-in',
        page: 'https://commons.wikimedia.org/wiki/File%3APaints_of_sunrise_on_Langtang_National_Park.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a7/Paints_of_sunrise_on_Langtang_National_Park.jpg/1920px-Paints_of_sunrise_on_Langtang_National_Park.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a7/Paints_of_sunrise_on_Langtang_National_Park.jpg/960px-Paints_of_sunrise_on_Langtang_National_Park.jpg',
        color: '#384654',
    },
    {
        id: 'wm-92540608',
        period: 'morning',
        author: 'Ctseelig',
        page:
            'https://commons.wikimedia.org/wiki/File%3A%C3%81rea_de_Prote%C3%A7%C3%A3o_Ambiental_da_Baleia_Franca_Claudio_Seelig_(01).jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/a/aa/%C3%81rea_de_Prote%C3%A7%C3%A3o_Ambiental_da_Baleia_Franca_Claudio_Seelig_%2801%29.jpg/1920px-%C3%81rea_de_Prote%C3%A7%C3%A3o_Ambiental_da_Baleia_Franca_Claudio_Seelig_%2801%29.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/a/aa/%C3%81rea_de_Prote%C3%A7%C3%A3o_Ambiental_da_Baleia_Franca_Claudio_Seelig_%2801%29.jpg/960px-%C3%81rea_de_Prote%C3%A7%C3%A3o_Ambiental_da_Baleia_Franca_Claudio_Seelig_%2801%29.jpg',
        color: '#384654',
    },
    {
        id: 'wm-82439234',
        period: 'morning',
        author: 'George Chernilevsky',
        page: 'https://commons.wikimedia.org/wiki/File%3ADesna_river_Vinn_meadow_2019_G01.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/6/69/Desna_river_Vinn_meadow_2019_G01.jpg/1920px-Desna_river_Vinn_meadow_2019_G01.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/6/69/Desna_river_Vinn_meadow_2019_G01.jpg/960px-Desna_river_Vinn_meadow_2019_G01.jpg',
        color: '#384654',
    },
    {
        id: 'wm-12565483',
        period: 'morning',
        author: 'Thomas Bresson',
        page: 'https://commons.wikimedia.org/wiki/File%3AVallee-brouillard.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/4/46/Vallee-brouillard.jpg/1920px-Vallee-brouillard.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/4/46/Vallee-brouillard.jpg/960px-Vallee-brouillard.jpg',
        color: '#384654',
    },
    {
        id: 'wm-50423958',
        period: 'morning',
        author: 'George Chernilevsky',
        page: 'https://commons.wikimedia.org/wiki/File%3ADesenka_meadow_2016_G1.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/d/de/Desenka_meadow_2016_G1.jpg/1920px-Desenka_meadow_2016_G1.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/d/de/Desenka_meadow_2016_G1.jpg/960px-Desenka_meadow_2016_G1.jpg',
        color: '#384654',
    },
    {
        id: 'wm-75638437',
        period: 'morning',
        author: 'Michal Klajban',
        page:
            'https://commons.wikimedia.org/wiki/File%3AA_small_loch_in_the_saddle_between_Beinn_an_Dothaidh_and_Beinn_Dorain%2C_Scotland_01.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/3/3f/A_small_loch_in_the_saddle_between_Beinn_an_Dothaidh_and_Beinn_Dorain%2C_Scotland_01.jpg/1920px-A_small_loch_in_the_saddle_between_Beinn_an_Dothaidh_and_Beinn_Dorain%2C_Scotland_01.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/3/3f/A_small_loch_in_the_saddle_between_Beinn_an_Dothaidh_and_Beinn_Dorain%2C_Scotland_01.jpg/960px-A_small_loch_in_the_saddle_between_Beinn_an_Dothaidh_and_Beinn_Dorain%2C_Scotland_01.jpg',
        color: '#384654',
    },
    {
        id: 'wm-69491278',
        period: 'morning',
        author: 'George Chernilevsky',
        page: 'https://commons.wikimedia.org/wiki/File%3ADesna_river_Vinn_meadow_2016_G9.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/c/c9/Desna_river_Vinn_meadow_2016_G9.jpg/1920px-Desna_river_Vinn_meadow_2016_G9.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/c/c9/Desna_river_Vinn_meadow_2016_G9.jpg/960px-Desna_river_Vinn_meadow_2016_G9.jpg',
        color: '#384654',
    },
    {
        id: 'wm-79364921',
        period: 'morning',
        author: 'Alex Arendar',
        page:
            'https://commons.wikimedia.org/wiki/File%3A%D0%A0%D0%B0%D0%BD%D0%BA%D0%BE%D0%B2%D1%96_%D0%BA%D0%BE%D0%BB%D1%8C%D0%BE%D1%80%D0%B8_%D1%83_%D0%B7%D0%B0%D0%BA%D0%B0%D0%B7%D0%BD%D0%B8%D0%BA%D1%83_%D0%91%D0%BE%D0%B1%D1%80%D0%BE%D0%B2%D0%BD%D1%8F.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/4/4b/%D0%A0%D0%B0%D0%BD%D0%BA%D0%BE%D0%B2%D1%96_%D0%BA%D0%BE%D0%BB%D1%8C%D0%BE%D1%80%D0%B8_%D1%83_%D0%B7%D0%B0%D0%BA%D0%B0%D0%B7%D0%BD%D0%B8%D0%BA%D1%83_%D0%91%D0%BE%D0%B1%D1%80%D0%BE%D0%B2%D0%BD%D1%8F.jpg/1920px-%D0%A0%D0%B0%D0%BD%D0%BA%D0%BE%D0%B2%D1%96_%D0%BA%D0%BE%D0%BB%D1%8C%D0%BE%D1%80%D0%B8_%D1%83_%D0%B7%D0%B0%D0%BA%D0%B0%D0%B7%D0%BD%D0%B8%D0%BA%D1%83_%D0%91%D0%BE%D0%B1%D1%80%D0%BE%D0%B2%D0%BD%D1%8F.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/4/4b/%D0%A0%D0%B0%D0%BD%D0%BA%D0%BE%D0%B2%D1%96_%D0%BA%D0%BE%D0%BB%D1%8C%D0%BE%D1%80%D0%B8_%D1%83_%D0%B7%D0%B0%D0%BA%D0%B0%D0%B7%D0%BD%D0%B8%D0%BA%D1%83_%D0%91%D0%BE%D0%B1%D1%80%D0%BE%D0%B2%D0%BD%D1%8F.jpg/960px-%D0%A0%D0%B0%D0%BD%D0%BA%D0%BE%D0%B2%D1%96_%D0%BA%D0%BE%D0%BB%D1%8C%D0%BE%D1%80%D0%B8_%D1%83_%D0%B7%D0%B0%D0%BA%D0%B0%D0%B7%D0%BD%D0%B8%D0%BA%D1%83_%D0%91%D0%BE%D0%B1%D1%80%D0%BE%D0%B2%D0%BD%D1%8F.jpg',
        color: '#384654',
    },
    {
        id: 'wm-59434639',
        period: 'morning',
        author: 'Q-lieb-in',
        page: 'https://commons.wikimedia.org/wiki/File%3AMorning_in_Langtang.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/f/f5/Morning_in_Langtang.jpg/1920px-Morning_in_Langtang.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/f/f5/Morning_in_Langtang.jpg/960px-Morning_in_Langtang.jpg',
        color: '#384654',
    },
    {
        id: 'wm-65629785',
        period: 'morning',
        author: 'Christian Ferrer',
        page: 'https://commons.wikimedia.org/wiki/File%3ALes_Aresquiers%2C_Frontignan.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e3/Les_Aresquiers%2C_Frontignan.jpg/1920px-Les_Aresquiers%2C_Frontignan.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e3/Les_Aresquiers%2C_Frontignan.jpg/960px-Les_Aresquiers%2C_Frontignan.jpg',
        color: '#384654',
    },
    {
        id: 'wm-7909245',
        period: 'morning',
        author: 'Herbythyme',
        page: 'https://commons.wikimedia.org/wiki/File%3AEarly_light_heron_fishing.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/f/f6/Early_light_heron_fishing.jpg/1920px-Early_light_heron_fishing.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/f/f6/Early_light_heron_fishing.jpg/960px-Early_light_heron_fishing.jpg',
        color: '#384654',
    },
    {
        id: 'wm-82798451',
        period: 'noon',
        author: 'Michal Klajban',
        page: 'https://commons.wikimedia.org/wiki/File%3ALake_Mystery%2C_Canterbury%2C_New_Zealand_05.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/9/9d/Lake_Mystery%2C_Canterbury%2C_New_Zealand_05.jpg/1920px-Lake_Mystery%2C_Canterbury%2C_New_Zealand_05.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/9/9d/Lake_Mystery%2C_Canterbury%2C_New_Zealand_05.jpg/960px-Lake_Mystery%2C_Canterbury%2C_New_Zealand_05.jpg',
        color: '#7a7e83',
    },
    {
        id: 'wm-79576933',
        period: 'noon',
        author: 'Jakub Fryš',
        page: 'https://commons.wikimedia.org/wiki/File%3ALake_in_Dome_Creek.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a3/Lake_in_Dome_Creek.jpg/1920px-Lake_in_Dome_Creek.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a3/Lake_in_Dome_Creek.jpg/960px-Lake_in_Dome_Creek.jpg',
        color: '#2d4559',
    },
    {
        id: 'wm-190830022',
        period: 'noon',
        author: 'Radek Kucharski',
        page: 'https://commons.wikimedia.org/wiki/File%3AWinter_in_Tatry_Mountains_-_Poland.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/4/4e/Winter_in_Tatry_Mountains_-_Poland.jpg/1920px-Winter_in_Tatry_Mountains_-_Poland.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/4/4e/Winter_in_Tatry_Mountains_-_Poland.jpg/960px-Winter_in_Tatry_Mountains_-_Poland.jpg',
        color: '#2d4559',
    },
    {
        id: 'wm-147986269',
        period: 'noon',
        author: 'Radomianin',
        page: 'https://commons.wikimedia.org/wiki/File%3AMount_Shasta%2C_Lake_Siskiyou%2C_SW_view.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/8/82/Mount_Shasta%2C_Lake_Siskiyou%2C_SW_view.jpg/1920px-Mount_Shasta%2C_Lake_Siskiyou%2C_SW_view.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/8/82/Mount_Shasta%2C_Lake_Siskiyou%2C_SW_view.jpg/960px-Mount_Shasta%2C_Lake_Siskiyou%2C_SW_view.jpg',
        color: '#2d4559',
    },
    {
        id: 'wm-168055558',
        period: 'noon',
        author: 'Tournasol7',
        page: 'https://commons.wikimedia.org/wiki/File%3ALac_de_Cap-de-Long_(22).jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/4/4b/Lac_de_Cap-de-Long_%2822%29.jpg/1920px-Lac_de_Cap-de-Long_%2822%29.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/4/4b/Lac_de_Cap-de-Long_%2822%29.jpg/960px-Lac_de_Cap-de-Long_%2822%29.jpg',
        color: '#2d4559',
    },
    {
        id: 'wm-97204177',
        period: 'noon',
        author: 'Krzysztof Golik',
        page: 'https://commons.wikimedia.org/wiki/File%3ALac_de_Roy_10.jpg',
        full: 'https://upload.wikimedia.org/wikipedia/commons/thumb/6/68/Lac_de_Roy_10.jpg/1920px-Lac_de_Roy_10.jpg',
        small: 'https://upload.wikimedia.org/wikipedia/commons/thumb/6/68/Lac_de_Roy_10.jpg/960px-Lac_de_Roy_10.jpg',
        color: '#2d4559',
    },
    {
        id: 'wm-40048703',
        period: 'noon',
        author: 'Шпиц',
        page:
            'https://commons.wikimedia.org/wiki/File%3A%D0%9F%D0%B0%D1%80%D0%BA_%D0%9F%D0%B5%D0%BB%D0%B8%D1%81%D1%82%D0%B5%D1%80_2015.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/d/d1/%D0%9F%D0%B0%D1%80%D0%BA_%D0%9F%D0%B5%D0%BB%D0%B8%D1%81%D1%82%D0%B5%D1%80_2015.jpg/1920px-%D0%9F%D0%B0%D1%80%D0%BA_%D0%9F%D0%B5%D0%BB%D0%B8%D1%81%D1%82%D0%B5%D1%80_2015.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/d/d1/%D0%9F%D0%B0%D1%80%D0%BA_%D0%9F%D0%B5%D0%BB%D0%B8%D1%81%D1%82%D0%B5%D1%80_2015.jpg/960px-%D0%9F%D0%B0%D1%80%D0%BA_%D0%9F%D0%B5%D0%BB%D0%B8%D1%81%D1%82%D0%B5%D1%80_2015.jpg',
        color: '#2d4559',
    },
    {
        id: 'wm-94537860',
        period: 'noon',
        author: 'Frank Schulenburg',
        page: 'https://commons.wikimedia.org/wiki/File%3AMount_Shasta_as_seen_from_Heart_Lake_in_September_2020.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/c/c6/Mount_Shasta_as_seen_from_Heart_Lake_in_September_2020.jpg/1920px-Mount_Shasta_as_seen_from_Heart_Lake_in_September_2020.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/c/c6/Mount_Shasta_as_seen_from_Heart_Lake_in_September_2020.jpg/960px-Mount_Shasta_as_seen_from_Heart_Lake_in_September_2020.jpg',
        color: '#2d4559',
    },
    {
        id: 'wm-915077',
        period: 'noon',
        author: 'Kenny Muir',
        page: 'https://commons.wikimedia.org/wiki/File%3AJokulsarlon_lake%2C_Iceland.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a5/Jokulsarlon_lake%2C_Iceland.jpg/1920px-Jokulsarlon_lake%2C_Iceland.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a5/Jokulsarlon_lake%2C_Iceland.jpg/960px-Jokulsarlon_lake%2C_Iceland.jpg',
        color: '#2d4559',
    },
    {
        id: 'wm-32123985',
        period: 'noon',
        author: 'Jacek Halicki',
        page: 'https://commons.wikimedia.org/wiki/File%3A2014_Paczk%C3%B3w%2C_staw.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/c/cf/2014_Paczk%C3%B3w%2C_staw.jpg/1920px-2014_Paczk%C3%B3w%2C_staw.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/c/cf/2014_Paczk%C3%B3w%2C_staw.jpg/960px-2014_Paczk%C3%B3w%2C_staw.jpg',
        color: '#2d4559',
    },
    {
        id: 'wm-79529895',
        period: 'evening',
        author: 'Jakub Fryš',
        page: 'https://commons.wikimedia.org/wiki/File%3AEvening_on_Kathleen_Lake.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/5/5b/Evening_on_Kathleen_Lake.jpg/1920px-Evening_on_Kathleen_Lake.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/5/5b/Evening_on_Kathleen_Lake.jpg/960px-Evening_on_Kathleen_Lake.jpg',
        color: '#3c2f3b',
    },
    {
        id: 'wm-156312259',
        period: 'noon',
        author: 'Jakub Hałun',
        page:
            'https://commons.wikimedia.org/wiki/File%3ABrei%C3%B0amerkurj%C3%B6kull_glacier%2C_Iceland%2C_20240719_1514_2687.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/4/4f/Brei%C3%B0amerkurj%C3%B6kull_glacier%2C_Iceland%2C_20240719_1514_2687.jpg/1920px-Brei%C3%B0amerkurj%C3%B6kull_glacier%2C_Iceland%2C_20240719_1514_2687.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/4/4f/Brei%C3%B0amerkurj%C3%B6kull_glacier%2C_Iceland%2C_20240719_1514_2687.jpg/960px-Brei%C3%B0amerkurj%C3%B6kull_glacier%2C_Iceland%2C_20240719_1514_2687.jpg',
        color: '#2d4559',
    },
    {
        id: 'wm-162037837',
        period: 'noon',
        author: 'Tournasol7',
        page: "https://commons.wikimedia.org/wiki/File%3ALac_d'Espingo_(6).jpg",
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/5/58/Lac_d%27Espingo_%286%29.jpg/1920px-Lac_d%27Espingo_%286%29.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/5/58/Lac_d%27Espingo_%286%29.jpg/960px-Lac_d%27Espingo_%286%29.jpg',
        color: '#2d4559',
    },
    {
        id: 'wm-40092680',
        period: 'evening',
        author: 'NicolasAlbuquerqueWolf',
        page: "https://commons.wikimedia.org/wiki/File%3ASunset_at_Noronhas'_beach.jpg",
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/1/1f/Sunset_at_Noronhas%27_beach.jpg/1920px-Sunset_at_Noronhas%27_beach.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/1/1f/Sunset_at_Noronhas%27_beach.jpg/960px-Sunset_at_Noronhas%27_beach.jpg',
        color: '#906d61',
    },
    {
        id: 'wm-79388950',
        period: 'evening',
        author: 'Michal Klajban',
        page:
            'https://commons.wikimedia.org/wiki/File%3ABlack_sand_beach_north_of_Kaikoura%2C_Canterbury%2C_New_Zealand.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/1/1b/Black_sand_beach_north_of_Kaikoura%2C_Canterbury%2C_New_Zealand.jpg/1920px-Black_sand_beach_north_of_Kaikoura%2C_Canterbury%2C_New_Zealand.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/1/1b/Black_sand_beach_north_of_Kaikoura%2C_Canterbury%2C_New_Zealand.jpg/960px-Black_sand_beach_north_of_Kaikoura%2C_Canterbury%2C_New_Zealand.jpg',
        color: '#3c2f3b',
    },
    {
        id: 'wm-7971444',
        period: 'evening',
        author: 'JJ Harrison ( https://www.jjharrison.com.au/ )',
        page: 'https://commons.wikimedia.org/wiki/File%3AClifton_Beach_4.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/d/dc/Clifton_Beach_4.jpg/1920px-Clifton_Beach_4.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/d/dc/Clifton_Beach_4.jpg/960px-Clifton_Beach_4.jpg',
        color: '#3c2f3b',
    },
    {
        id: 'wm-179299426',
        period: 'evening',
        author: 'Achim Lammerts (Syntaxys)',
        page: 'https://commons.wikimedia.org/wiki/File%3A2025-11-18_D300-7869_Achim-Lammerts_Neupotz-Altrhein.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e2/2025-11-18_D300-7869_Achim-Lammerts_Neupotz-Altrhein.jpg/1920px-2025-11-18_D300-7869_Achim-Lammerts_Neupotz-Altrhein.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/e/e2/2025-11-18_D300-7869_Achim-Lammerts_Neupotz-Altrhein.jpg/960px-2025-11-18_D300-7869_Achim-Lammerts_Neupotz-Altrhein.jpg',
        color: '#3c2f3b',
    },
    {
        id: 'wm-92581386',
        period: 'evening',
        author: 'Basile Morin',
        page:
            'https://commons.wikimedia.org/wiki/File%3AColorful_sky_with_orange_clouds_reflecting_in_the_water_of_a_paddy_field%2C_at_sunset%2C_Vang_Vieng%2C_Laos.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/8/8f/Colorful_sky_with_orange_clouds_reflecting_in_the_water_of_a_paddy_field%2C_at_sunset%2C_Vang_Vieng%2C_Laos.jpg/1920px-Colorful_sky_with_orange_clouds_reflecting_in_the_water_of_a_paddy_field%2C_at_sunset%2C_Vang_Vieng%2C_Laos.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/8/8f/Colorful_sky_with_orange_clouds_reflecting_in_the_water_of_a_paddy_field%2C_at_sunset%2C_Vang_Vieng%2C_Laos.jpg/960px-Colorful_sky_with_orange_clouds_reflecting_in_the_water_of_a_paddy_field%2C_at_sunset%2C_Vang_Vieng%2C_Laos.jpg',
        color: '#3c2f3b',
    },
    {
        id: 'wm-47116091',
        period: 'evening',
        author: 'Dominicus Johannes Bergsma',
        page:
            'https://commons.wikimedia.org/wiki/File%3ABevroren_landschap_bij_zonsopgang._It_S%C3%BAd_De_Fryske_Marren_02.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/2/25/Bevroren_landschap_bij_zonsopgang._It_S%C3%BAd_De_Fryske_Marren_02.jpg/1920px-Bevroren_landschap_bij_zonsopgang._It_S%C3%BAd_De_Fryske_Marren_02.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/2/25/Bevroren_landschap_bij_zonsopgang._It_S%C3%BAd_De_Fryske_Marren_02.jpg/960px-Bevroren_landschap_bij_zonsopgang._It_S%C3%BAd_De_Fryske_Marren_02.jpg',
        color: '#3c2f3b',
    },
    {
        id: 'wm-7891693',
        period: 'evening',
        author: 'JJ Harrison ( https://www.jjharrison.com.au/ )',
        page: 'https://commons.wikimedia.org/wiki/File%3AMortimer_Bay_1900.jpg',
        full: 'https://upload.wikimedia.org/wikipedia/commons/2/2a/Mortimer_Bay_1900.jpg',
        small: 'https://upload.wikimedia.org/wikipedia/commons/2/2a/Mortimer_Bay_1900.jpg',
        color: '#3c2f3b',
    },
    {
        id: 'wm-6744434',
        period: 'evening',
        author: 'JJ Harrison ( https://www.jjharrison.com.au/ )',
        page: 'https://commons.wikimedia.org/wiki/File%3AHoneymoon_Bay_Sunset_2.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/b/b7/Honeymoon_Bay_Sunset_2.jpg/1920px-Honeymoon_Bay_Sunset_2.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/b/b7/Honeymoon_Bay_Sunset_2.jpg/960px-Honeymoon_Bay_Sunset_2.jpg',
        color: '#3c2f3b',
    },
    {
        id: 'wm-155254293',
        period: 'evening',
        author: 'Basile Morin',
        page:
            'https://commons.wikimedia.org/wiki/File%3AColorful_sky_with_pink_and_blue_clouds_reflecting_in_the_water_of_a_paddy_field_at_dusk_in_Don_Det_Laos.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/9/9e/Colorful_sky_with_pink_and_blue_clouds_reflecting_in_the_water_of_a_paddy_field_at_dusk_in_Don_Det_Laos.jpg/1920px-Colorful_sky_with_pink_and_blue_clouds_reflecting_in_the_water_of_a_paddy_field_at_dusk_in_Don_Det_Laos.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/9/9e/Colorful_sky_with_pink_and_blue_clouds_reflecting_in_the_water_of_a_paddy_field_at_dusk_in_Don_Det_Laos.jpg/960px-Colorful_sky_with_pink_and_blue_clouds_reflecting_in_the_water_of_a_paddy_field_at_dusk_in_Don_Det_Laos.jpg',
        color: '#3c2f3b',
    },
    {
        id: 'wm-92989304',
        period: 'evening',
        author: 'Basile Morin',
        page:
            'https://commons.wikimedia.org/wiki/File%3ABlue_stormy_clouds_at_sunset_with_water_reflection_and_a_pirogue_moored_to_the_bank%2C_in_Don_Det%2C_Laos.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/8/8d/Blue_stormy_clouds_at_sunset_with_water_reflection_and_a_pirogue_moored_to_the_bank%2C_in_Don_Det%2C_Laos.jpg/1920px-Blue_stormy_clouds_at_sunset_with_water_reflection_and_a_pirogue_moored_to_the_bank%2C_in_Don_Det%2C_Laos.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/8/8d/Blue_stormy_clouds_at_sunset_with_water_reflection_and_a_pirogue_moored_to_the_bank%2C_in_Don_Det%2C_Laos.jpg/960px-Blue_stormy_clouds_at_sunset_with_water_reflection_and_a_pirogue_moored_to_the_bank%2C_in_Don_Det%2C_Laos.jpg',
        color: '#3c2f3b',
    },
    {
        id: 'wm-17567634',
        period: 'evening',
        author: 'Alchemist-hp ( www.pse-mendelejew.de )',
        page: 'https://commons.wikimedia.org/wiki/File%3ACrepuscular_rays_at_Sunset_near_Waterberg_Plateau.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/9/92/Crepuscular_rays_at_Sunset_near_Waterberg_Plateau.jpg/1920px-Crepuscular_rays_at_Sunset_near_Waterberg_Plateau.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/9/92/Crepuscular_rays_at_Sunset_near_Waterberg_Plateau.jpg/960px-Crepuscular_rays_at_Sunset_near_Waterberg_Plateau.jpg',
        color: '#3c2f3b',
    },
    {
        id: 'wm-59437020',
        period: 'night',
        author: 'Pravin Mishra',
        page: 'https://commons.wikimedia.org/wiki/File%3AMilky_Way_Galaxy_As_Seen_From_Amphulaptsa_Base_Camp.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/b/b7/Milky_Way_Galaxy_As_Seen_From_Amphulaptsa_Base_Camp.jpg/1920px-Milky_Way_Galaxy_As_Seen_From_Amphulaptsa_Base_Camp.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/b/b7/Milky_Way_Galaxy_As_Seen_From_Amphulaptsa_Base_Camp.jpg/960px-Milky_Way_Galaxy_As_Seen_From_Amphulaptsa_Base_Camp.jpg',
        color: '#3b4d69',
    },
    {
        id: 'wm-143032322',
        period: 'night',
        author: 'Giles Laurent',
        page:
            'https://commons.wikimedia.org/wiki/File%3A039_Northern_lights_over_M%C3%BDvatn_(Iceland)_Photo_by_Giles_Laurent.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/9/99/039_Northern_lights_over_M%C3%BDvatn_%28Iceland%29_Photo_by_Giles_Laurent.jpg/1920px-039_Northern_lights_over_M%C3%BDvatn_%28Iceland%29_Photo_by_Giles_Laurent.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/9/99/039_Northern_lights_over_M%C3%BDvatn_%28Iceland%29_Photo_by_Giles_Laurent.jpg/960px-039_Northern_lights_over_M%C3%BDvatn_%28Iceland%29_Photo_by_Giles_Laurent.jpg',
        color: '#141c2c',
    },
    {
        id: 'wm-60089763',
        period: 'night',
        author: 'EduardoMSNeves',
        page: 'https://commons.wikimedia.org/wiki/File%3APedra_Azul_Milky_Way.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/8/80/Pedra_Azul_Milky_Way.jpg/1920px-Pedra_Azul_Milky_Way.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/8/80/Pedra_Azul_Milky_Way.jpg/960px-Pedra_Azul_Milky_Way.jpg',
        color: '#141c2c',
    },
    {
        id: 'wm-63391471',
        period: 'night',
        author: 'Kristian Pikner',
        page: 'https://commons.wikimedia.org/wiki/File%3AVirmalised_15.09.2017_-_Aurora_Borealis_15.09.2017_copy.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/8/86/Virmalised_15.09.2017_-_Aurora_Borealis_15.09.2017_copy.jpg/1920px-Virmalised_15.09.2017_-_Aurora_Borealis_15.09.2017_copy.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/8/86/Virmalised_15.09.2017_-_Aurora_Borealis_15.09.2017_copy.jpg/960px-Virmalised_15.09.2017_-_Aurora_Borealis_15.09.2017_copy.jpg',
        color: '#141c2c',
    },
    {
        id: 'wm-45591215',
        period: 'night',
        author: 'Martin Mark',
        page:
            'https://commons.wikimedia.org/wiki/File%3AIn_the_photo_there_is_one_Perseid%2C_Milky_Way_and_Andromega_galaxy_and_light_pollution_on_the_horizon_-_Luhasoo_bog_in_Estonia.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/3/32/In_the_photo_there_is_one_Perseid%2C_Milky_Way_and_Andromega_galaxy_and_light_pollution_on_the_horizon_-_Luhasoo_bog_in_Estonia.jpg/1920px-In_the_photo_there_is_one_Perseid%2C_Milky_Way_and_Andromega_galaxy_and_light_pollution_on_the_horizon_-_Luhasoo_bog_in_Estonia.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/3/32/In_the_photo_there_is_one_Perseid%2C_Milky_Way_and_Andromega_galaxy_and_light_pollution_on_the_horizon_-_Luhasoo_bog_in_Estonia.jpg/960px-In_the_photo_there_is_one_Perseid%2C_Milky_Way_and_Andromega_galaxy_and_light_pollution_on_the_horizon_-_Luhasoo_bog_in_Estonia.jpg',
        color: '#141c2c',
    },
    {
        id: 'wm-69480644',
        period: 'night',
        author: 'Pavel.shyshkouski',
        page: 'https://commons.wikimedia.org/wiki/File%3AAurora_in_Abisko_near_Tornetr%C3%A4sk.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a6/Aurora_in_Abisko_near_Tornetr%C3%A4sk.jpg/1920px-Aurora_in_Abisko_near_Tornetr%C3%A4sk.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a6/Aurora_in_Abisko_near_Tornetr%C3%A4sk.jpg/960px-Aurora_in_Abisko_near_Tornetr%C3%A4sk.jpg',
        color: '#141c2c',
    },
    {
        id: 'wm-198807835',
        period: 'night',
        author: 'Lviatour',
        page: 'https://commons.wikimedia.org/wiki/File%3AM45-Les_Pl%C3%A9iades_Hamois_le_28-12-2024-Luc_Viatour.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/f/ff/M45-Les_Pl%C3%A9iades_Hamois_le_28-12-2024-Luc_Viatour.jpg/1920px-M45-Les_Pl%C3%A9iades_Hamois_le_28-12-2024-Luc_Viatour.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/f/ff/M45-Les_Pl%C3%A9iades_Hamois_le_28-12-2024-Luc_Viatour.jpg/960px-M45-Les_Pl%C3%A9iades_Hamois_le_28-12-2024-Luc_Viatour.jpg',
        color: '#141c2c',
    },
    {
        id: 'wm-199346287',
        period: 'night',
        author: 'Lviatour',
        page: 'https://commons.wikimedia.org/wiki/File%3AM13-Hamois-26-04-2025-Luc-Viatour.jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/7/7f/M13-Hamois-26-04-2025-Luc-Viatour.jpg/1920px-M13-Hamois-26-04-2025-Luc-Viatour.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/7/7f/M13-Hamois-26-04-2025-Luc-Viatour.jpg/960px-M13-Hamois-26-04-2025-Luc-Viatour.jpg',
        color: '#141c2c',
    },
    {
        id: 'wm-61797653',
        period: 'night',
        author: 'Johannes Groll followhansi',
        page: 'https://commons.wikimedia.org/wiki/File%3ALofoten%2C_Norway_(Unsplash).jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/8/86/Lofoten%2C_Norway_%28Unsplash%29.jpg/1920px-Lofoten%2C_Norway_%28Unsplash%29.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/8/86/Lofoten%2C_Norway_%28Unsplash%29.jpg/960px-Lofoten%2C_Norway_%28Unsplash%29.jpg',
        color: '#141c2c',
    },
    {
        id: 'wm-53660215',
        period: 'night',
        author: 'Kristian Pikner',
        page: 'https://commons.wikimedia.org/wiki/File%3AVirmalised_18.03.15_(2).jpg',
        full:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/0/07/Virmalised_18.03.15_%282%29.jpg/1920px-Virmalised_18.03.15_%282%29.jpg',
        small:
            'https://upload.wikimedia.org/wikipedia/commons/thumb/0/07/Virmalised_18.03.15_%282%29.jpg/960px-Virmalised_18.03.15_%282%29.jpg',
        color: '#141c2c',
    },
]

export function toCuratedBackgroundImage(item: CuratedWallpaper): BackgroundImage {
    return {
        format: 'image',
        color: item.color,
        urls: {
            full: item.full,
            small: item.small,
        },
        username: item.author,
        page: item.page,
        download: item.full,
    }
}

export function getCuratedDaylightList(period?: string, shuffle = true): BackgroundImage[] {
    const slot = normalizeDaylightSlot(period)
    const filtered = CURATED_DAYLIGHT_WALLPAPERS.filter((item) => item.period === slot)
    const copy = [...filtered]
    if (shuffle) {
        for (let i = copy.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1))
            const tmp = copy[i]
            copy[i] = copy[j]
            copy[j] = tmp
        }
    }
    return copy.map(toCuratedBackgroundImage)
}

export function isCuratedOnlineUrl(url?: string): boolean {
    if (!url) return false
    return url.startsWith('https://upload.wikimedia.org/') ||
        url.startsWith('https://images.unsplash.com/') ||
        url.startsWith('https://picsum.photos/')
}
