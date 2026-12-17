import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { useApp } from './store'
import './style.css'

history.scrollRestoration = 'manual'
const app = createApp(App).use(createPinia())
useApp()
  .init()
  .then(() => app.mount('#root'))
