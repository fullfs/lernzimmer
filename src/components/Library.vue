<script setup lang="ts">
import { computed } from 'vue'
import { useApp } from '../store'
import { books, book, chapterCover, seriesCover } from '../content'
import ChapterList from './ChapterList.vue'
import { fetching, libraryError, refreshLibrary } from '../library'
const a = useApp()
const last = computed(() => book(a.data.read.last?.id ?? null))
const series = computed(() => [...new Set(books.map((b) => b.series))])
const chapters = (name: string) => books.filter((b) => b.series === name).sort((a, b) => a.num - b.num)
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
      <div class="cover" :aria-label="'Chapter ' + last.num">
        <img v-if="chapterCover(last)" :src="chapterCover(last)" alt="" />
        <span>{{ last.num }}</span>
      </div>
      <div>
        <div class="t">{{ last.title }}</div>
        <div class="sub">{{ last.series }}</div>
      </div>
    </div>
  </button>
  <section v-for="name in series" :key="name" class="card story">
    <header
      data-act="book"
      :data-series="name"
      role="button"
      tabindex="0"
      @click="a.series = name"
      @keydown.enter="a.series = name"
    >
      <img v-if="seriesCover(name)" :src="seriesCover(name)" alt="" />
      <div>
        <h2>{{ name }}</h2>
        <div class="small muted">
          {{ chapters(name)[0]?.genre }} · {{ chapters(name).length }}
          {{ chapters(name).length === 1 ? 'chapter' : 'chapters' }}
        </div>
      </div>
    </header>
    <ChapterList :series="name" />
  </section>
</template>
<style scoped>
.chapter {
  display: block;
  width: 100%;
  text-align: left;
}
.chapter .cover {
  position: relative;
  width: 48px;
  height: 48px;
  flex: none;
  align-self: flex-start;
  border-radius: 10px;
  overflow: hidden;
  background: var(--accent2);
}
.chapter .cover img {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: cover;
}
.chapter .cover span {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: #fff;
  -webkit-text-stroke: 5px rgb(0 0 0 / 0.75);
  paint-order: stroke fill;
  font-size: 1.8rem;
  font-weight: 800;
  line-height: 1;
}
.story {
  padding: 0;
  overflow: hidden;
}
.story header {
  cursor: pointer;
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 16px;
}
@media (hover: hover) {
  .story header:hover {
    background: var(--hover);
  }
  .story header:hover h2 {
    color: var(--hover-ink);
  }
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
</style>
