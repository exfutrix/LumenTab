import { compressAsDataUri, imageDimensions } from '../../shared/compress.ts'
import { storage } from '../../storage.ts'

function readFileAsDataUri(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => {
            if (typeof reader.result === 'string' && reader.result.startsWith('data:')) {
                resolve(reader.result)
                return
            }
            reject(new Error('Failed to encode icon file'))
        }
        reader.onerror = () => reject(new Error('Failed to read icon file'))
        reader.readAsDataURL(file)
    })
}

async function convertIconFileToDataUri(file: File): Promise<string> {
    if (!file.size || file.size <= 0) {
        throw new Error('Icon file is empty')
    }
    if (!file.type.startsWith('image/')) {
        throw new Error('Icon file must be an image')
    }

    const isSmall = file.size < 16000
    const type = file.type.replace('image/', '')

    if (isSmall) {
        if (type.includes('svg')) {
            const objectUrl = URL.createObjectURL(file)
            try {
                await imageDimensions(objectUrl)
            } finally {
                URL.revokeObjectURL(objectUrl)
            }
            return await readFileAsDataUri(file)
        }
        if (type.includes('png')) {
            return await compressAsDataUri(file, {
                square: true,
                type: 'png',
                q: 1.0,
            })
        }
    }

    return await compressAsDataUri(file, {
        type: type.includes('png') ? 'png' : 'jpeg',
        square: true,
        size: 144,
        q: .8,
    })
}

export async function storeIconFile(id: string, file: File): Promise<string> {
    const uri = await convertIconFileToDataUri(file)

    storage.local.set({ [`x-icon-${id}`]: uri })

    return uri
}
