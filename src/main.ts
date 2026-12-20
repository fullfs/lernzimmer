import { createApp, watch } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { useApp } from './store'
import { installNavigation } from './navigation'
import './style.css'
import { loadLibrary, trackChapter } from './library'
import { startSync, takeSyncLink } from './sync'
import { startChoices } from './choices'

takeSyncLink()
loadLibrary()
history.scrollRestoration = 'manual'
const app = createApp(App).use(createPinia())
useApp()
  .init()
  .then(() => {
    const store = useApp()
    const system = matchMedia('(prefers-color-scheme: dark)')
    function applyTheme() {
      const mode = store.data.set.theme ?? 'system'
      const dark = mode === 'dark' || (mode === 'system' && system.matches)
      const root = document.documentElement
      root.dataset.theme = dark ? 'dark' : 'light'
      document.querySelector<HTMLMetaElement>('#metaTheme')!.content = getComputedStyle(root)
        .getPropertyValue('--bg')
        .trim()
    }
    watch(() => store.data.set.theme, applyTheme, { immediate: true })
    system.addEventListener('change', applyTheme)
    installNavigation()
    app.mount('#root')
    trackChapter(store)
    startChoices()
    startSync(store)
  })
