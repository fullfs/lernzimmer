<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, onUpdated, ref, watch } from 'vue'
import { resumeRevision } from '../sync'
import { answerOf } from '../choices'
import { useApp, type Position } from '../store'
import { type Chapter, lookup } from '../content'
import { Tokens } from './Tokens'
import Panel from './Panel.vue'
import ChoiceCard from './ChoiceCard.vue'
const { chapter: t } = defineProps<{ chapter: Chapter }>()
const a = useApp()
const reader = ref<HTMLElement>()
// A choice message can bring its own word translations.
function own(word: string, gloss?: string): [string, string] | undefined {
  if (!gloss) return
  try {
    const low = word.toLowerCase()
    const entries: { de: string; en: string; forms?: string[] }[] = JSON.parse(gloss)
    const hit = entries.find((e) =>
      [e.de, e.de.replace(/^(der|die|das) /, ''), ...(e.forms ?? [])].some(
        (f) => f.toLowerCase() === low,
      ),
    )
    return hit && [hit.de, hit.en]
  } catch {}
}
// A blocking choice without an answer hides the rest of the chapter.
const stop = computed(() => {
  const i = t.sents.findIndex((s) => s.choice?.blocks && !answerOf(t.id, s.choice.id))
  return i < 0 ? Infinity : i
})
const scenes = computed(() =>
  t.scenes
    .map((scene) => ({ ...scene, paras: scene.paras.filter((p) => p[0] <= stop.value) }))
    .filter((scene) => scene.paras.length),
)
// Read to the end counts only for a complete, fully shown chapter.
const complete = computed(() => !t.unfinished && stop.value === Infinity)
let last: HTMLElement | undefined,
  time = 0
function tap(e: MouseEvent) {
  const w = (e.target as Element).closest<HTMLElement>('.w')
  if (!w) {
    a.sheet = null
    return
  }
  // Story sentences carry their index; choice texts carry their own translation.
  const el = w.closest<HTMLElement>('.s, .cs')!
  const sentence = el.classList.contains('cs')
    ? { de: el.dataset.de!, ru: el.dataset.en!, ph: [] }
    : t.sents[Number(el.dataset.i)]
  const word = w.textContent!
  const [de, ru, u] = own(word, el.dataset.gloss) ?? lookup(word, t) ?? [word, 'Not in the glossary']
  const whole = last === w && Date.now() - time < 380
  last = whole ? undefined : w
  time = Date.now()
  a.sheet = {
    de,
    ru,
    u,
    word,
    sentence,
    whole,
    target: whole ? el : w,
    ex: sentence.de,
    src: t.series + ' ' + t.num,
  }
}
watch(
  () => a.sheet,
  (v) => {
    if (!v) last = undefined
  },
)
const progress = ref(0)
function updateProgress() {
  const max = document.documentElement.scrollHeight - window.innerHeight
  const y = Math.max(0, window.scrollY)
  progress.value = max <= 0 || y >= max - 1 ? 100 : Math.floor((100 * y) / max)
}
let timer = 0
let pending: Position | undefined
let lastY = 0
let moved = false
let suspended = document.hidden
function flush() {
  clearTimeout(timer)
  timer = 0
  if (pending) a.data.read.pos[t.id] = pending
  pending = undefined
}
function edge() {
  return document.querySelector<HTMLElement>('.top')!.offsetHeight + 8
}
let sentences: NodeListOf<HTMLElement> | undefined
function capture() {
  const ss = (sentences ??= reader.value?.querySelectorAll<HTMLElement>('.s'))
  if (!ss?.length) return
  const top = edge()
  let lo = 0,
    hi = ss.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (ss[mid].getBoundingClientRect().bottom <= top) lo = mid + 1
    else hi = mid
  }
  const anchor = ss[Math.min(lo, ss.length - 1)]
  // A sentence can span many more lines on a phone. Locate the first
  // readable word, keeping the sentence offset for older clients.
  const words = anchor.querySelectorAll<HTMLElement>('.w')
  const word = Array.from(words).findIndex((w) => {
    const rect = w.getBoundingClientRect()
    return rect.top + rect.height / 2 >= top - 8
  })
  pending = {
    ...(word >= 0 ? { word, wordOffset: words[word].getBoundingClientRect().top - top } : {}),
    index: Number(anchor.dataset.i),
    anchor: t.sents[Number(anchor.dataset.i)].de,
    offset: anchor.getBoundingClientRect().top - top,
    start: window.scrollY <= 0,
  }
}
function schedule() {
  if (suspended || document.hidden || window.scrollY === lastY) return
  lastY = window.scrollY
  moved = true
  updateProgress()
  // The saved anchor is the top line, which never reaches the last sentence.
  if (progress.value === 100 && complete.value && a.data.read.seen[t.id] !== 2)
    a.data.read.seen[t.id] = 2
  capture()
  if (!timer) timer = window.setTimeout(flush, 200)
}
function suspend() {
  // A locked phone can report a different layout. Keep the last visible anchor.
  suspended = true
  flush()
}
function visibility() {
  if (document.hidden) suspend()
  else if (suspended) {
    suspended = false
    moved = false
    restorePosition()
  }
}
function leave() {
  // A quick reload may precede the browser's first scroll event.
  schedule()
  suspend()
}
function restorePosition() {
  const pos = a.data.read.pos[t.id]
  let index = typeof pos === 'number' ? pos : pos?.index
  if (typeof pos === 'object' && pos.anchor && t.sents[index]?.de !== pos.anchor) {
    const hits = t.sents.flatMap((s, i) => (s.de === pos.anchor ? [i] : []))
    index =
      hits.sort((a, b) => Math.abs(a - pos.index) - Math.abs(b - pos.index))[0] ??
      Math.min(index, t.sents.length - 1)
  }
  const target = reader.value!.querySelector('.s[data-i="' + index + '"]')
  if (!target || !pos || (typeof pos === 'object' && pos.start)) window.scrollTo(0, 0)
  else {
    const word =
      typeof pos === 'object' && pos.word !== undefined && pos.anchor === t.sents[index]?.de
        ? target.querySelectorAll('.w')[pos.word]
        : undefined
    const offset = typeof pos === 'number' ? 0 : word ? (pos.wordOffset ?? 0) : pos.offset
    window.scrollBy(0, (word ?? target).getBoundingClientRect().top - edge() - offset)
  }
  lastY = window.scrollY
  updateProgress()
}
// The rendered sentences change with a new revision or an answered choice.
onUpdated(() => {
  sentences = undefined
})
// A new revision of the open chapter: keep the sentence at the top of the screen.
watch(
  () => t,
  () => {
    if (suspended) return
    capture()
    flush()
  },
  { flush: 'pre' },
)
watch(
  () => t,
  () => {
    sentences = undefined
    if (!suspended) restorePosition()
  },
  { flush: 'post' },
)
// Background sync updates the bookmark, never the active viewport.
watch(
  resumeRevision,
  () => {
    if (!suspended && !document.hidden && !moved) restorePosition()
  },
  { flush: 'post' },
)
onMounted(() => {
  restorePosition()
  window.addEventListener('resize', updateProgress)
  window.addEventListener('scroll', schedule, { passive: true })
  window.addEventListener('pagehide', leave)
  document.addEventListener('visibilitychange', visibility)
})
onBeforeUnmount(() => {
  leave()
  window.removeEventListener('resize', updateProgress)
  window.removeEventListener('scroll', schedule)
  window.removeEventListener('pagehide', leave)
  document.removeEventListener('visibilitychange', visibility)
})
</script>
<template>
  <Teleport to="#reading-progress">
    <span class="progress" role="progressbar" aria-label="Reading progress" :aria-valuenow="progress"
      >{{ progress }}%</span
    >
  </Teleport>
  <div ref="reader" id="reader" class="reader" :data-chapter="t.id" @click="tap">
    <template v-for="(scene, n) in scenes" :key="n">
      <h3 v-if="scene.h" class="scene" :class="{ glyph: !/\p{L}/u.test(scene.h) }">{{ scene.h }}</h3>
      <template v-for="p in scene.paras" :key="p[0]">
        <Panel v-if="t.sents[p[0]].panel" :sents="t.sents" :indices="p" />
        <p v-else>
          <template v-for="(i, j) in p" :key="i"
            >{{ j ? ' ' : '' }}<span class="s" :data-i="i"><Tokens :text="t.sents[i].de" /></span
          ></template>
        </p>
        <ChoiceCard
          v-if="t.sents[p.at(-1)!].choice"
          :chapter="t.id"
          :choice="t.sents[p.at(-1)!].choice!"
          :continued="p.at(-1)! < t.sents.length - 1"
        />
      </template>
    </template>
    <p v-if="stop !== Infinity" class="hint">The story continues after your choice.</p>
    <p v-else-if="t.unfinished" class="hint" data-hint="unfinished" lang="de">Fortsetzung folgt…</p>
    <p v-else class="hint">Ende von Chapter {{ t.num }}</p>
  </div>
</template>
<style scoped>
.progress {
  color: var(--accent);
  font-size: 0.875rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
</style>
