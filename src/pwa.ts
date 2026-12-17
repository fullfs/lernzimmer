import { ref } from 'vue'
import { useApp } from './store'
export const updateReady = ref(false)
export const online = /^https?:$/.test(location.protocol)
let registration: ServiceWorkerRegistration | undefined
export function register() {
  if (!import.meta.env.PROD || !online || !('serviceWorker' in navigator)) return
  const sw = navigator.serviceWorker
  let controlled = !!sw.controller
  sw.addEventListener('controllerchange', () => {
    if (controlled) updateReady.value = true
    controlled = true
  })
  sw.register('./sw.js')
    .then((r) => (registration = r))
    .catch(() => useApp().notify('Couldn’t enable offline mode'))
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) registration?.update().catch(() => {})
  })
}
export async function checkUpdate() {
  const app = useApp()
  if (!registration) return app.notify('Can’t check for updates')
  try {
    await registration.update()
    app.notify(
      registration.installing
        ? 'Downloading update'
        : updateReady.value
          ? 'Update ready'
          : 'You’re up to date',
    )
  } catch {
    app.notify('No internet connection')
  }
}
