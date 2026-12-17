<script setup lang="ts">
import { watch, onMounted, onUnmounted } from 'vue'
import { useApp, type Tab } from './store'
import Library from './components/Library.vue'
import Chapter from './components/Chapter.vue'
import Settings from './components/Settings.vue'
import Dictionary from './components/Dictionary.vue'
import Words from './components/Words.vue'
import Drills from './components/Drills.vue'
import Sheet from './components/Sheet.vue'
import { updateReady, register } from './pwa'
const a = useApp()

function home() {
  if (a.tab === 'texts' && !a.chapter && !a.settings) window.scrollTo(0, 0)
  a.open(null)
  go('texts')
}
function go(t: Tab) {
  if (t === a.tab && !a.settings) {
    if (t === 'texts') a.open(null)
  }
  a.settings = false
  a.tab = t
}
watch(
  () => [a.tab, a.settings, a.chapter, a.sub],
  () => {
    if (!a.reading) window.scrollTo(0, 0)
  },
  { flush: 'post' },
)
function outside(e: Event) {
  if (!(e.target as Element).closest('#sheetIn,.res,#reader .w')) a.sheet = null
}
onMounted(() => {
  document.addEventListener('click', outside, true)
  register()
})
onUnmounted(() => document.removeEventListener('click', outside, true))
function reload() {
  location.reload()
}
</script>
<template>
  <header class="top">
    <h1>
      <button class="home" aria-label="Lernzimmer home" @click="home">
        <svg
          aria-hidden="true"
          width="46"
          height="46"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M12 6Q7 3 2 5V20Q7 18 12 21Q17 18 22 20V5Q17 3 12 6V21" />
        </svg>
        <span>Lernzimmer<small>Deutsch · A2–B1</small></span>
      </button>
    </h1>
    <div class="sp"></div>
    <div id="reading-progress" v-show="a.reading"></div>
    <button class="iconbtn" id="setBtn" @click="a.settings = !a.settings" aria-label="Settings">
      <svg
        aria-hidden="true"
        width="21"
        height="21"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.7"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path
          d="M3 6H8M12 6H21M3 12H14M18 12H21M3 18H6M10 18H21M12 6a2 2 0 1 1-4 0a2 2 0 1 1 4 0M18 12a2 2 0 1 1-4 0a2 2 0 1 1 4 0M10 18a2 2 0 1 1-4 0a2 2 0 1 1 4 0"
        />
      </svg>
    </button>
  </header>
  <main id="app">
    <Settings v-if="a.settings" />
    <template v-else-if="a.tab === 'texts'">
      <Chapter v-if="a.current" :chapter="a.current" :key="a.current.id" />
      <Library v-else />
    </template>
    <KeepAlive>
      <Words v-if="!a.settings && a.tab === 'words'" />
      <Drills v-else-if="!a.settings && a.tab === 'drills'" />
      <Dictionary v-else-if="!a.settings && a.tab === 'dict'" />
    </KeepAlive>
  </main>
  <nav class="tabs" id="tabs">
    <button data-tab="texts" :class="{ on: !a.settings && a.tab === 'texts' }" @click="go('texts')">
      <span class="ic"
        ><svg
          aria-hidden="true"
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M12 6Q7 3 2 5V20Q7 18 12 21Q17 18 22 20V5Q17 3 12 6V21" /></svg></span
      >Texts
    </button>
    <button data-tab="words" :class="{ on: !a.settings && a.tab === 'words' }" @click="go('words')">
      <span class="ic"
        ><svg
          aria-hidden="true"
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M3 8H18V20H3ZM6 4H21V16M7 12H14M7 16H11" /></svg></span
      >Words
    </button>
    <button data-tab="drills" :class="{ on: !a.settings && a.tab === 'drills' }" @click="go('drills')">
      <span class="ic"
        ><svg
          aria-hidden="true"
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M3 6L5 8L9 4M12 6H21M3 13L5 15L9 11M12 13H21M12 20H21" /></svg></span
      >Drills
    </button>
    <button data-tab="dict" :class="{ on: !a.settings && a.tab === 'dict' }" @click="go('dict')">
      <span class="ic"
        ><svg
          aria-hidden="true"
          width="21"
          height="21"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M17 10a7 7 0 1 1-14 0a7 7 0 1 1 14 0M15 15L21 21" /></svg></span
      >Dictionary
    </button>
  </nav>
  <Sheet />
  <div class="toast" id="toast" :class="{ on: a.toast }">{{ a.toast }}</div>
  <div v-if="updateReady" id="upd">
    <span>Update available</span><button class="btn sm" @click="reload">Update</button>
  </div>
</template>
<style>
#upd {
  position: fixed;
  left: 12px;
  right: 12px;
  top: calc(10px + env(safe-area-inset-top));
  z-index: 99;
  background: var(--card);
  border: 2px solid var(--accent2);
  padding: 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
</style>
