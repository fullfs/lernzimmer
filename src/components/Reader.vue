<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { useApp } from '../store'
import { type Chapter, G, glossIdx } from '../content'
import { Tokens } from './Tokens'
import Panel from './Panel.vue'
const { chapter: t } = defineProps<{ chapter: Chapter }>()
const a = useApp()
const reader = ref<HTMLElement>()
let last: HTMLElement | undefined,
  time = 0
function tap(e: MouseEvent) {
  const w = (e.target as Element).closest<HTMLElement>('.w')
  if (!w) {
    a.sheet = null
    return
  }
  const el = w.closest<HTMLElement>('.s')!
  const sentence = t.sents[Number(el.dataset.i)]
  const word = w.textContent!
  const meaning = t.glossary?.get(word) ?? t.glossary?.get(word.toLowerCase())
  const [de, ru] = meaning ? [word, meaning] : (G.e[glossIdx(word)] ?? [word, 'Not in the glossary'])
  const whole = last === w && Date.now() - time < 380
  last = whole ? undefined : w
  time = Date.now()
  a.sheet = {
    de,
    ru,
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
function edge() {
  const tabs = document.querySelector<HTMLElement>('.seg')!
  return parseFloat(getComputedStyle(tabs).top) + tabs.offsetHeight + 8
}
function save() {
  clearTimeout(timer)
  timer = 0
  const ss = reader.value?.querySelectorAll<HTMLElement>('.s')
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
  a.data.read.pos[t.id] = {
    index: Number(anchor.dataset.i),
    anchor: t.sents[Number(anchor.dataset.i)].de,
    offset: anchor.getBoundingClientRect().top - top,
    start: window.scrollY <= 0,
  }
}
function schedule() {
  updateProgress()
  if (!timer) timer = window.setTimeout(save, 200)
}
function hide() {
  if (document.hidden) save()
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
  else
    window.scrollBy(
      0,
      target.getBoundingClientRect().top - edge() - (typeof pos === 'number' ? 0 : pos.offset),
    )
  updateProgress()
}
watch(
  () => a.data.read,
  (read, previous) => {
    if (JSON.stringify(read.pos[t.id]) !== JSON.stringify(previous.pos[t.id])) restorePosition()
  },
  { flush: 'post' },
)
onMounted(() => {
  restorePosition()
  window.addEventListener('resize', updateProgress)
  window.addEventListener('scroll', schedule, { passive: true })
  window.addEventListener('pagehide', save)
  document.addEventListener('visibilitychange', hide)
})
onBeforeUnmount(() => {
  save()
  window.removeEventListener('resize', updateProgress)
  window.removeEventListener('scroll', schedule)
  window.removeEventListener('pagehide', save)
  document.removeEventListener('visibilitychange', hide)
})
</script>
<template>
  <Teleport to="#reading-progress">
    <span class="progress" role="progressbar" aria-label="Reading progress" :aria-valuenow="progress"
      >{{ progress }}%</span
    >
  </Teleport>
  <div ref="reader" id="reader" class="reader" :data-chapter="t.id" @click="tap">
    <template v-for="(scene, n) in t.scenes" :key="n">
      <h3 v-if="scene.h" class="scene">{{ scene.h }}</h3>
      <template v-for="p in scene.paras" :key="p[0]">
        <Panel v-if="t.sents[p[0]].panel" :sents="t.sents" :indices="p" />
        <p v-else>
          <template v-for="(i, j) in p" :key="i"
            >{{ j ? ' ' : '' }}<span class="s" :data-i="i"><Tokens :text="t.sents[i].de" /></span
          ></template>
        </p> </template
    ></template>
    <p class="hint">Ende von Chapter {{ t.num }}</p>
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
