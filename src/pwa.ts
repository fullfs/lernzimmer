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
    .catch(() => useApp().notify('Не удалось включить офлайн-режим'))
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) registration?.update().catch(() => {})
  })
}
export async function checkUpdate() {
  const app = useApp()
  if (!registration) return app.notify('Проверка недоступна')
  try {
    await registration.update()
    app.notify(
      registration.installing
        ? 'Обновление загружается'
        : updateReady.value
          ? 'Обновление готово'
          : 'У тебя последняя версия',
    )
  } catch {
    app.notify('Нет интернета')
  }
}
