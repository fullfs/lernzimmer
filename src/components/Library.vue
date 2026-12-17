<script setup lang="ts">
import { computed } from 'vue'
import { useApp } from '../store'
import { books, book, cover, type Chapter } from '../content'
import { connected, sync } from '../sync'
import { fetching, libraryError } from '../library'
const a = useApp()
const last = computed(() => book(a.data.read.last?.id ?? null))
const series = computed(() => [...new Set(books.map((b) => b.series))])
const done = (t: Chapter) => t.ex?.filter((_, i) => a.data.read.done[t.id]?.[i]).length || 0

function greet() {
  const hr = new Date().getHours()
  return hr < 5 ? 'Gute Nacht!' : hr < 11 ? 'Guten Morgen!' : hr < 18 ? 'Hallo!' : 'Guten Abend!'
}
</script>
<template>
  <div class="card soft row" style="gap: 12px; flex-wrap: nowrap">
    <div style="width: 64px; flex: none">
      <svg
        aria-hidden="true"
        width="48"
        height="48"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.7"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M12 6Q7 3 2 5V20Q7 18 12 21Q17 18 22 20V5Q17 3 12 6V21" />
      </svg>
    </div>
    <div>
      <b>{{ greet() }}</b>
      <div class="small muted">
        Tap a word for its translation. Double-tap to translate the whole sentence.
      </div>
    </div>
  </div>
  <div v-if="!books.length" class="card">
    <template v-if="!connected">
      <p>Connect Sync to download your library for offline reading.</p>
      <button class="btn sm" @click="a.settings = true">Open settings</button>
    </template>
    <p v-else-if="fetching">Loading library…</p>
    <template v-else>
      <p>{{ libraryError ? 'Could not load the library.' : 'No chapters yet.' }}</p>
      <button class="btn sm" @click="sync()">Refresh</button>
    </template>
  </div>
  <button v-if="last" class="card chapter" data-act="open" :data-id="last.id" @click="a.open(last.id)">
    <div class="small muted" style="font-weight: 800">CONTINUE READING</div>
    <div class="ep" style="margin-top: 6px">
      <img v-if="cover(last.id)" class="num" :src="cover(last.id)" alt="" />
      <div v-else class="num">{{ last.num }}</div>
      <div>
        <div class="t">{{ last.title }}</div>
        <div class="sub">{{ last.series }}</div>
      </div>
    </div>
  </button>
  <template v-for="name in series" :key="name">
    <h2>{{ name }}</h2>
    <button
      class="card chapter"
      v-for="t in books.filter((b) => b.series === name).sort((a, b) => a.num - b.num)"
      :key="t.id"
      data-act="open"
      :data-id="t.id"
      @click="a.open(t.id)"
    >
      <div class="ep">
        <img v-if="cover(t.id)" class="num" :src="cover(t.id)" alt="" />
        <div v-else class="num">{{ t.num }}</div>
        <div style="flex: 1; min-width: 0">
          <div class="t">{{ t.title }}</div>
          <div class="sub">
            Chapter {{ t.num }} · {{ t.sents.length }}
            {{ t.sents.length === 1 ? 'sentence' : 'sentences'
            }}{{ a.data.read.seen[t.id] ? ' · opened' : '' }}
          </div>
          <template v-if="t.ex?.length"
            ><div class="bar"><i :style="{ width: (done(t) * 100) / t.ex.length + '%' }" /></div>
            <div class="sub">Exercises: {{ done(t) }} of {{ t.ex.length }}</div></template
          >
        </div>
      </div>
    </button>
    <p class="small muted" style="text-align: center">
      {{ books.find((b) => b.series === name)?.genre }}
    </p>
  </template>
</template>
<style scoped>
.chapter {
  display: block;
  width: 100%;
  text-align: left;
}
</style>
