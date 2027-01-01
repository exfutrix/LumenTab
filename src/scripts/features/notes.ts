import { hexColorFromSplitRange } from '../shared/dom.ts'
import { getLang, tradThis } from '../utils/translations.ts'
import { opacityFromHex } from '../shared/generic.ts'
import { onSettingsLoad } from '../utils/onsettingsload.ts'
import { eventDebounce } from '../utils/debounce.ts'
import { toggleSettingsDropdown } from '../settings.ts'
import PocketEditor from 'pocket-editor'
import { langList } from '../langs.ts'
import { storage } from '../storage.ts'

import type { Notes } from '../../types/sync.ts'

type NotesEvent = {
    text?: string
    align?: string
    width?: string
    background?: true
}

const container = document.getElementById('notes_container')

export function notes(init?: Notes, event?: NotesEvent): void {
    if (event) {
        updateNotes(event)
        return
    }

    if (init) {
        init.on ? initNotes(init) : onSettingsLoad(() => initNotes(init))
    }
}

export async function enableAndShowNotes(): Promise<void> {
    const data = await storage.sync.get('notes')
    if (!data?.notes) {
        return
    }
    data.notes.on = true
    storage.sync.set({ notes: data.notes })
    if (!document.getElementById('pocket-editor')) {
        initNotes(data.notes)
    } else {
        handleToggle(true)
    }
    const checkbox = document.getElementById('i_notes') as HTMLInputElement | null
    if (checkbox) {
        checkbox.checked = true
    }
    if (document.getElementById('notes_options')) {
        toggleSettingsDropdown('notes_options', true)
    }
}

async function updateNotes(event: NotesEvent): Promise<void> {
    const notes = (await storage.sync.get('notes'))?.notes

    if (!notes) {
        return
    }

    if (event?.text !== undefined) {
        notes.text = event.text
    }

    if (event?.align !== undefined) {
        notes.align = event.align
        handleAlign(notes.align)
    }

    if (event?.width !== undefined) {
        notes.width = Number.parseInt(event.width)
        handleWidth(notes.width)
    }

    if (event?.background) {
        notes.background = hexColorFromSplitRange('notes-background-range')
        handleBackground(notes.background)
    }

    eventDebounce({ notes })
}

//
//	Funcs
//

function initNotes(init: Notes): void {
    document.getElementById('pocket-editor')?.remove()

    handleAlign(init.align)
    handleWidth(init.width)
    handleBackground(init.background)
    handleToggle(init.on)

    init.text = init.text ?? translateNotesText()

    if (container && !container.dataset.imeBound) {
        container.dataset.imeBound = 'true'
        container.addEventListener(
            'keydown',
            (event) => {
                if (event.isComposing || event.keyCode === 229) {
                    if (
                        event.key === 'ArrowUp' ||
                        event.key === 'ArrowDown' ||
                        event.key === 'ArrowLeft' ||
                        event.key === 'ArrowRight' ||
                        event.key === 'Enter' ||
                        event.key === 'Escape'
                    ) {
                        event.stopPropagation()
                    }
                }
            },
            true,
        )
    }

    new PocketEditor('#notes_container', { text: init.text, id: 'pocket-editor' }).oninput((content) => {
        updateNotes({ text: content })
    })
}

function handleToggle(state: boolean): void {
    container?.classList.toggle('hidden', !state)
}

function handleAlign(value: string): void {
    container?.classList.toggle('center-align', value === 'center')
    container?.classList.toggle('right-align', value === 'right')
}

function handleWidth(value?: number): void {
    if (value) {
        document.documentElement.style.setProperty('--notes-width', `${value.toString()}em`)
    }
}

function handleBackground(hex = '#fff2'): void {
    if (container) {
        container?.classList.toggle('opaque', hex.includes('#fff') && opacityFromHex(hex) > 7)
        document.documentElement.style.setProperty('--notes-background', hex)
    }
}

function translateNotesText(): string {
    let lang = getLang()

    if (!(lang && lang in langList)) {
        lang = 'en'
    }

    const line1 = tradThis('Edit this note')
    const line2 = tradThis('With markdown titles, lists, and checkboxes')
    const line3 = tradThis('Learn more on <url>')

    return `## ${line1}!\n\n[ ] ${line2}\n\n[ ] ${line3.replace('<url>', 'https://github.com/exfutrix/LumenTab')}`
}
