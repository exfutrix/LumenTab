import { BROWSER } from '../defaults.ts'

export function isSoftwareWebglRenderer(vendor: string, renderer: string): boolean {
    if (vendor.includes('Google') && renderer.includes('SwiftShader')) {
        return true
    }
    return /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render driver|\bwarp\b/i.test(renderer)
}

export function setPotatoComputerMode(): void {
    if (BROWSER === 'firefox' || BROWSER === 'safari') {
        // firefox fingerprinting protection disables webgl info, smh
        // safari always have hardware acceleration, no need for potato
        return
    }

    const fourHours = 1000 * 60 * 60 * 4
    const isPotato = localStorage.potato === 'yes'
    const expirationTime = Date.now() - Number.parseInt(localStorage.lastPotatoCheck ?? '0')

    if (expirationTime < fourHours) {
        document.body.classList.toggle('potato', isPotato)
        return
    }

    const canvas = document.createElement('canvas')
    const gl = canvas?.getContext('webgl')
    const debugInfo = gl?.getExtension('WEBGL_debug_renderer_info')

    if ((BROWSER === 'chrome' || BROWSER === 'edge' || BROWSER === 'opera') && !gl) {
        localStorage.potato = 'yes'
        localStorage.lastPotatoCheck = String(Date.now())
        document.body.classList.add('potato')
        return
    }

    const vendor = String(gl?.getParameter(debugInfo?.UNMASKED_VENDOR_WEBGL ?? 0) ?? '')
    const renderer = String(gl?.getParameter(debugInfo?.UNMASKED_RENDERER_WEBGL ?? 0) ?? '')
    const detectedPotato = isSoftwareWebglRenderer(vendor, renderer)

    localStorage.potato = detectedPotato ? 'yes' : 'no'
    localStorage.lastPotatoCheck = String(Date.now())
    document.body.classList.toggle('potato', detectedPotato)
}
