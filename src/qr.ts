import { encode } from 'uqr'
import jsQR from 'jsqr'

// One SVG path of the dark modules, one unit per module, with a quiet zone of 2.
export function qrPath(text: string) {
  const { data, size } = encode(text, { ecc: 'M', border: 2 })
  let d = ''
  data.forEach((row, y) => row.forEach((dark, x) => dark && (d += `M${x} ${y}h1v1h-1z`)))
  return { d, size }
}

// Reads QR codes from the camera until one is found or the scan is stopped.
// Uses the browser's BarcodeDetector where there is one, jsQR elsewhere (iOS).
export async function scanQr(video: HTMLVideoElement, signal: AbortSignal): Promise<string> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'environment' },
    audio: false,
  })
  try {
    video.srcObject = stream
    video.setAttribute('playsinline', '')
    video.muted = true
    await video.play()
    const Detector = (window as any).BarcodeDetector
    const native = Detector && (await Detector.getSupportedFormats?.())?.includes('qr_code')
    const detector = native ? new Detector({ formats: ['qr_code'] }) : null
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    while (!signal.aborted) {
      await new Promise((r) => setTimeout(r, 150))
      if (!video.videoWidth) continue
      if (detector) {
        const [code] = await detector.detect(video)
        if (code?.rawValue) return code.rawValue
        continue
      }
      // Scale large frames down: jsQR is fast enough on about 640 pixels.
      const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight))
      canvas.width = Math.round(video.videoWidth * scale)
      canvas.height = Math.round(video.videoHeight * scale)
      context.drawImage(video, 0, 0, canvas.width, canvas.height)
      const image = context.getImageData(0, 0, canvas.width, canvas.height)
      const code = jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' })
      if (code?.data) return code.data
    }
    throw new DOMException('Scan stopped', 'AbortError')
  } finally {
    for (const track of stream.getTracks()) track.stop()
    video.srcObject = null
  }
}
