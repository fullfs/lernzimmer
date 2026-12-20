<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue'
import { seriesCover, showExercises } from './content'
import { useApp, type Tab } from './store'
import Library from './components/Library.vue'
import Chapter from './components/Chapter.vue'
import Book from './components/Book.vue'
import Settings from './components/Settings.vue'
import Dictionary from './components/Dictionary.vue'
import Words from './components/Words.vue'
import Drills from './components/Drills.vue'
import Sheet from './components/Sheet.vue'
import { updateReady, register } from './pwa'
import { connected, status } from './sync'
const a = useApp()
// An open chapter puts its book in the header; on narrow screens Text/Words move into a menu.
const chap = computed(() => (!a.settings && a.tab === 'texts' && a.current) || null)
const menu = ref(false)
const parts = computed(
  () =>
    [
      ['read', 'Text'],
      ...(showExercises && chap.value?.ex?.length ? [['ex', 'Exercises']] : []),
      ['voc', 'Words'],
    ] as ['read' | 'ex' | 'voc', string][],
)
function pick(v: 'read' | 'ex' | 'voc') {
  a.sub = v
  menu.value = false
}
function showBook() {
  a.series = chap.value!.series
  a.open(null)
}
function openSettings() {
  menu.value = false
  a.settings = true
}
watch(chap, () => (menu.value = false))
// Blue while a sync key is set and the last attempt worked; gray otherwise.
const synced = computed(() => connected.value && !/failed|Invalid/.test(status.value))

function home() {
  if (a.tab === 'texts' && !a.chapter && !a.settings) window.scrollTo(0, 0)
  a.open(null)
  a.series = null
  go('texts')
}
function go(t: Tab) {
  if (t === a.tab && !a.settings) {
    if (t === 'texts') {
      a.open(null)
      a.series = null
    }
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
  if (!(e.target as Element).closest('.menu')) menu.value = false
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
  <header class="top" :class="{ chap }">
    <h1>
      <button class="home" aria-label="Lernzimmer home" @click="home">
        <svg aria-hidden="true" class="logo" width="46" height="46" viewBox="130 160 740 720" overflow="visible">
          <defs>
            <clipPath id="logo-ribbon">
              <path
                d="M629 270Q629 259 640 258Q696 248 752 258Q763 259 763 270L763 440Q763 462 744 451L696 415L648 451Q629 462 629 440Z"
              />
            </clipPath>
          </defs>
          <g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">
            <path
              d="M161 320C245 264 391 270 500 350C609 270 755 264 839 320V760Q653 677 500 790Q347 677 161 760Z"
              class="page"
              stroke-width="57"
            />
            <path d="M500 350V790" stroke-width="47" />
            <path d="M275 401L250 506H310M356 434H412L343 506H404" stroke-width="25" />
            <path d="M254 573H418M254 627H361" stroke-width="28" opacity=".4" />
            <g clip-path="url(#logo-ribbon)" stroke="none">
              <path fill="#252525" d="M627 250H765V460H627Z" />
              <path fill="#da292f" d="M627 319Q696 304 765 319V460H627Z" />
              <path fill="#ffbf0b" d="M627 379Q696 364 765 379V460H627Z" />
            </g>
            <path
              d="M657 209L638 169M707 193L720 125M754 208L797 174"
              stroke="#ffba0a"
              stroke-width="24"
            />
          </g>
        </svg>
        <span>Lernzimmer<small>Deutsch</small></span>
      </button>
    </h1>
    <div v-if="chap" class="cbar">
      <button class="book" data-act="book" aria-label="Book page" @click="showBook">
        <img
          v-if="seriesCover(chap.series)"
          :src="seriesCover(chap.series)"
          width="34"
          height="34"
          alt=""
        />
        <span
          ><b>{{ chap.series }}</b
          ><small>{{ chap.num }} · {{ chap.title }}</small></span
        >
      </button>
      <div class="mini">
        <button
          v-for="[v, label] in parts"
          :key="v"
          data-act="sub"
          :data-v="v"
          :class="{ on: a.sub === v }"
          @click="pick(v)"
        >
          {{ label }}
        </button>
      </div>
    </div>
    <div class="sp"></div>
    <div id="reading-progress" v-show="a.reading"></div>
    <button
      class="sync"
      id="syncIcon"
      :class="{ on: synced }"
      :aria-label="synced ? 'Sync on' : 'Sync off'"
      :title="connected ? status || 'Sync on' : 'Sync off'"
      @click="openSettings"
    >
      <svg
        aria-hidden="true"
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <g transform="translate(12 12) scale(.85) translate(-12 -12)" stroke-width="2.35">
          <path d="M4.61 7.8A8.5 8.5 0 0 1 20.21 9.8M19.39 16.2A8.5 8.5 0 0 1 3.79 14.2" />
          <path
            transform="rotate(30 12 12)"
            d="M18 6l2.5 2.5M20.5 3.5v5h-5M6 18l-2.5-2.5M3.5 20.5v-5h5"
          />
        </g>
        <template v-if="!synced">
          <path d="M19.5 3.5l-15 17" stroke="var(--card)" stroke-width="4" />
          <path d="M19.5 3.5l-15 17" />
        </template>
      </svg>
    </button>
    <div v-if="chap" class="menu">
      <button class="iconbtn" id="menuBtn" aria-label="Menu" :aria-expanded="menu" @click="menu = !menu">
        <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="12" cy="5" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="12" cy="19" r="1.8" />
        </svg>
      </button>
      <div v-if="menu" class="list">
        <button
          v-for="[v, label] in parts"
          :key="v"
          :data-menu="v"
          :class="{ on: a.sub === v }"
          @click="pick(v)"
        >
          {{ label }}<span v-if="a.sub === v">✓</span>
        </button>
        <hr />
        <button data-menu="settings" @click="openSettings">Settings</button>
      </div>
    </div>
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
      <Book v-else-if="a.series" :series="a.series" :key="a.series" />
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
