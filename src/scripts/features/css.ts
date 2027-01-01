import { onSettingsLoad } from '../utils/onsettingsload.ts'
import { stringMaxSize } from '../shared/generic.ts'
import { debounce } from '../utils/debounce.ts'
import { tradThis } from '../utils/translations.ts'
import { storage } from '../storage.ts'

const saveCustomCss = debounce((val: string) => {
    void storage.sync.set({ css: val })
}, 250)

export function customCss(init?: string, event?: { styling: string }): void {
    const stylelink = document.getElementById('styles') as HTMLStyleElement

    if (event) {
        if (event?.styling !== undefined) {
            const val = stringMaxSize(event.styling, 8080)
            stylelink.textContent = val
            saveCustomCss(val)
        }

        return
    }

    if (init) {
        stylelink.textContent = stringMaxSize(init, 8080)
    }

    onSettingsLoad(async () => {
        const { createCssEditor } = await import('./csseditor.ts')

        const options = {
            language: 'css',
            lineNumbers: false,
            wordWrap: true,
            insertSpaces: false,
            value: init || '',
        }

        const editor = createCssEditor(options)
        const tabCommand = editor.keyCommandMap.Tab

        editor.textarea.id = 'css-editor-textarea'
        editor.textarea.maxLength = 8080
        editor.textarea.setAttribute('aria-labelledby', 'lbl-css')
        editor.textarea.placeholder = tradThis('Type in your custom CSS')

        editor.on('update', (value) => {
            const val = stringMaxSize(value, 8080)
            saveCustomCss(val)
            stylelink.textContent = val
        })

        editor.textarea.addEventListener('blur', () => {
            saveCustomCss.cancel()
            const val = stringMaxSize(editor.value, 8080)
            void storage.sync.set({ css: val })
        })

        editor.keyCommandMap.Tab = (e, selection, value) => {
            if (document.body.matches('.tabbing')) {
                return false
            }

            return tabCommand?.(e, selection, value)
        }
    })
}
