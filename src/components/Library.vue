<script setup lang="ts">
import { computed } from 'vue'
import { useApp } from '../store'
import { books, book, seriesCover, showExercises, type Chapter } from '../content'
import { fetching, libraryError, refreshLibrary } from '../library'
const a = useApp()
const last = computed(() => book(a.data.read.last?.id ?? null))
const series = computed(() => [...new Set(books.map((b) => b.series))])
const done = (t: Chapter) => t.ex?.filter((_, i) => a.data.read.done[t.id]?.[i]).length || 0
const chapters = (name: string) => books.filter((b) => b.series === name).sort((a, b) => a.num - b.num)
// Share of the chapter read, from the saved reading position; null if never opened.
// A chapter scrolled to the end counts as read even after scrolling back.
function progress(t: Chapter) {
  if (a.data.read.seen[t.id] === 2) return 100
  const pos = a.data.read.pos[t.id]
  if (pos === undefined && !a.data.read.seen[t.id]) return null
  const index = typeof pos === 'number' ? pos : (pos?.index ?? 0)
  return t.sents.length > 1 ? Math.min(100, Math.round((index * 100) / (t.sents.length - 1))) : 100
}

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
    <p v-if="fetching">Loading library…</p>
    <template v-else>
      <p>{{ libraryError ? 'Could not load the library.' : 'No chapters yet.' }}</p>
      <button class="btn sm" @click="refreshLibrary(a)">Refresh</button>
    </template>
  </div>
  <button v-if="last" class="card chapter" data-act="open" :data-id="last.id" @click="a.open(last.id)">
    <div class="small muted" style="font-weight: 800">CONTINUE READING</div>
    <div class="ep" style="margin-top: 6px">
      <img v-if="seriesCover(last.series)" class="num" :src="seriesCover(last.series)" alt="" />
      <div v-else class="num">{{ last.num }}</div>
      <div>
        <div class="t">{{ last.title }}</div>
        <div class="sub">{{ last.series }} · Chapter {{ last.num }}</div>
      </div>
    </div>
  </button>
  <section v-for="name in series" :key="name" class="card story">
    <header>
      <img v-if="seriesCover(name)" :src="seriesCover(name)" alt="" />
      <div>
        <h2>{{ name }}</h2>
        <div class="small muted">
          {{ chapters(name)[0]?.genre }} · {{ chapters(name).length }}
          {{ chapters(name).length === 1 ? 'chapter' : 'chapters' }}
        </div>
      </div>
    </header>
    <button
      v-for="t in chapters(name)"
      :key="t.id"
      class="row-ch"
      data-act="open"
      :data-id="t.id"
      @click="a.open(t.id)"
    >
      <span class="n">{{ t.num }}</span>
      <span class="body">
        <span class="t">{{ t.title }}</span>
        <span class="sub"
          >{{ t.sents.length }} {{ t.sents.length === 1 ? 'sentence' : 'sentences' }}</span
        >
        <template v-if="showExercises && t.ex?.length">
          <span class="sub">Exercises: {{ done(t) }} of {{ t.ex.length }}</span>
        </template>
      </span>
      <span v-if="progress(t) !== null" class="state">{{ progress(t) }}%</span>
      <span v-else class="state new">new</span>
      <span class="go" aria-hidden="true">›</span>
    </button>
  </section>
</template>
<style scoped>
.chapter {
  display: block;
  width: 100%;
  text-align: left;
}
.story {
  padding: 0;
  overflow: hidden;
}
.story header {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 16px;
}
/* Same size as the cover in Continue reading. */
.story header img {
  width: 48px;
  height: 48px;
  flex: none;
  border-radius: 10px;
  object-fit: cover;
}
.story h2 {
  margin: 0 0 4px;
}
.row-ch {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 10px 12px;
  text-align: left;
  border-top: 1px solid var(--line);
}
.row-ch:active {
  background: var(--soft);
}
.row-ch .n {
  width: 28px;
  flex: none;
  text-align: center;
  font-weight: 700;
  color: var(--muted);
}
.row-ch .body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.row-ch .t {
  font-weight: 600;
  line-height: 1.25;
}
.row-ch .sub {
  font-size: 0.82rem;
  color: var(--muted);
}
.row-ch .state {
  flex: none;
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--muted);
}
.row-ch .state.new {
  color: var(--accent);
}
.row-ch .go {
  flex: none;
  font-size: 1.3rem;
  color: var(--muted);
}
</style>
