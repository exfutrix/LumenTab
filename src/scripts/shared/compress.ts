interface CompressOptions {
    type?: 'jpeg' | 'png' | 'webp'
    size?: number
    q?: number
    raw?: boolean
    square?: boolean
}

async function loadOnCanvas(url: string, options: CompressOptions): Promise<HTMLCanvasElement> {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    const img = new Image()

    if (!ctx) {
        throw new Error('Cannot get canvas context')
    }

    await new Promise((resolve, reject) => {
        img.onload = () => {
            const { size, square, raw } = options
            const imgWidth = img.naturalWidth || img.width
            const imgHeight = img.naturalHeight || img.height

            if (imgWidth <= 0 || imgHeight <= 0) {
                img.remove()
                reject(new Error('Invalid image dimensions'))
                return
            }

            if (raw || !size) {
                canvas.width = imgWidth
                canvas.height = imgHeight
                ctx?.drawImage(img, 0, 0)

                img.remove()
                resolve(true)
                return
            }

            const isLandscape = imgWidth > imgHeight
            let sx = 0
            let sy = 0
            let sWidth = imgWidth
            let sHeight = imgHeight
            let dWidth = size
            let dHeight = size

            if (!square) {
                if (isLandscape) {
                    dHeight = size
                    dWidth = (imgWidth / imgHeight) * size
                } else {
                    dWidth = size
                    dHeight = (imgHeight / imgWidth) * size
                }
            } else {
                if (isLandscape) {
                    sx = (imgWidth - imgHeight) / 2
                    sWidth = sHeight = imgHeight
                } else {
                    sy = (imgHeight - imgWidth) / 2
                    sWidth = sHeight = imgWidth
                }
            }

            canvas.width = dWidth
            canvas.height = dHeight

            ctx.drawImage(img, sx, sy, sWidth, sHeight, 0, 0, dWidth, dHeight)

            img.remove()
            resolve(true)
        }
        img.onerror = () => {
            img.remove()
            reject(new Error('Image decode failed'))
        }

        img.src = url
    })

    return canvas
}

export async function imageDimensions(src: string): Promise<{ width: number; height: number }> {
    const img = new Image()
    let width = 0
    let height = 0

    await new Promise((resolve, reject) => {
        img.addEventListener('load', () => {
            width = img.naturalWidth || img.width
            height = img.naturalHeight || img.height
            img.remove()
            if (width <= 0 || height <= 0) {
                reject(new Error('Invalid image dimensions'))
                return
            }
            resolve(true)
        })
        img.addEventListener('error', () => {
            img.remove()
            reject(new Error('Image decode failed'))
        })

        img.src = src
    })

    return { width, height }
}

export async function compressAsBlob(elem: Blob | string, options: CompressOptions): Promise<Blob> {
    const type = options.type ?? 'jpeg'
    const q = options.q ?? 0.9
    let objectUrl: string | undefined

    if (typeof elem === 'object') {
        objectUrl = URL.createObjectURL(elem)
        elem = objectUrl
    }

    try {
        const canvas = await loadOnCanvas(elem, options)
        const ctx = canvas.getContext('2d')
        const newBlob = await new Promise<Blob | null>((resolve) => {
            ctx?.canvas.toBlob(resolve, `image/${type}`, q)
        })

        if (!newBlob) {
            throw new Error('Image compression failed')
        }

        return newBlob
    } finally {
        if (objectUrl) {
            URL.revokeObjectURL(objectUrl)
        }
    }
}

export async function compressAsDataUri(elem: Blob | string, options: CompressOptions): Promise<string> {
    const type = options.type ?? 'jpeg'
    const q = options.q ?? 1.0
    const objectUrl = typeof elem === 'object' ? URL.createObjectURL(elem) : null

    try {
        const src = objectUrl ?? (elem as string)
        const canvas = await loadOnCanvas(src, options)
        return canvas.toDataURL(`image/${type}`, q)
    } finally {
        if (objectUrl) {
            URL.revokeObjectURL(objectUrl)
        }
    }
}

export async function svgToText(file: File): Promise<string> {
    const reader = new FileReader()

    const data: string = await new Promise((resolve) => {
        reader.onload = () => {
            resolve(reader.result?.toString() ?? '')
        }

        reader.readAsText(file)
    })

    return data
}
