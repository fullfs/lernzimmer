import { useApp } from './store'
export const canSpeak = 'speechSynthesis' in window
export function speak(s: string) {
  try {
    const u = new SpeechSynthesisUtterance(s)
    u.lang = 'de-DE'
    u.rate = 0.9
    u.voice = speechSynthesis.getVoices().find((v) => /^de/i.test(v.lang)) ?? null
    speechSynthesis.cancel()
    speechSynthesis.speak(u)
  } catch {
    useApp().notify('Озвучка недоступна')
  }
}
export const bare = (x: string) => x.replace(/^(der|die|das|sich) /, '')
export function shuffle<T>(a: T[]) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
export function today() {
  const d = new Date()
  return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000 - 4 * 3600000) / 86400000)
}
export function norm(x: string) {
  return String(x)
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[.…!?,;:„“"«»()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
