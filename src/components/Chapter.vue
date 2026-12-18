<script setup lang="ts">
import { computed, ref, nextTick } from 'vue'
import { books, seriesCover, showExercises, type Chapter } from '../content'
import { useApp } from '../store'
import Reader from './Reader.vue'
const { chapter: t } = defineProps<{ chapter: Chapter }>()
const a = useApp()
const siblings = computed(() => books.filter((b) => b.series === t.series).sort((a, b) => a.num - b.num))
const prev = computed(() => siblings.value[siblings.value.indexOf(t) - 1]),
  next = computed(() => siblings.value[siblings.value.indexOf(t) + 1])
const revealed = ref(new Set<string>())
const done = computed(() => a.data.read.done[t.id] || {})
function mark(i: number) {
  const d = (a.data.read.done[t.id] ??= {})
  d[i] = !d[i]
  if (d[i]) a.notify('Gut gemacht!')
}
function toggle(key: string) {
  if (revealed.value.has(key)) revealed.value.delete(key)
  else revealed.value.add(key)
}
function all(i: number) {
  return t.ex![i].items.every((_, j) => revealed.value.has(i + '-' + j))
}
function expand(i: number) {
  const hide = all(i)
  t.ex![i].items.forEach((_, j) => {
    const key = i + '-' + j
    if (hide) revealed.value.delete(key)
    else revealed.value.add(key)
  })
}
function add(items: string[][]) {
  let n = 0
  for (const [de, ru] of items) if (!has(de) && a.add({ de, ru, src: t.series + ' ' + t.num })) n++
  a.notify(n ? 'Words added: ' + n : 'Already in your practice list')
}
function has(de: string) {
  return a.cards.some((c) => c.de === de)
}
async function find(q: string) {
  const i = t.sents.findIndex((s) => s.de.toLowerCase().includes(q.toLowerCase()))
  if (i < 0) return a.notify('Not found')
  a.sub = 'read'
  await nextTick()
  const target = document.querySelector('#reader .s[data-i="' + i + '"]')
  target?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  target?.classList.add('flash')
  setTimeout(() => target?.classList.remove('flash'), 2400)
}
</script>
<template>
  <button class="back" data-act="closeText" @click="a.open(null)">‹ All texts</button>
  <div class="bookbar">
    <img v-if="seriesCover(t.series)" :src="seriesCover(t.series)" width="36" height="36" alt="" />
    <div class="name">{{ t.series }}</div>
    <div class="mini">
      <button data-act="sub" data-v="read" :class="{ on: a.sub === 'read' }" @click="a.sub = 'read'">
        Text</button
      ><button
        v-if="showExercises && t.ex?.length"
        data-act="sub"
        data-v="ex"
        :class="{ on: a.sub === 'ex' }"
        @click="a.sub = 'ex'"
      >
        Exercises</button
      ><button data-act="sub" data-v="voc" :class="{ on: a.sub === 'voc' }" @click="a.sub = 'voc'">
        Words
      </button>
    </div>
  </div>
  <div class="titlebox">
    <div class="tt">{{ t.title }}</div>
  </div>
  <div v-if="prev || next" class="chnav">
    <button v-if="prev" @click="a.open(prev.id)">‹ Chapter {{ prev.num }}</button><span v-else /><button
      v-if="next"
      @click="a.open(next.id)"
    >
      Chapter {{ next.num }} ›
    </button>
  </div>
  <template v-if="a.sub === 'read'">
    <Reader :chapter="t" />
    <div class="row" style="justify-content: center; margin: 14px 0">
      <button v-if="showExercises && t.ex?.length" class="btn ghost" @click="a.sub = 'ex'">
        Go to exercises</button
      ><button class="btn" v-if="next" @click="a.open(next.id)">Chapter {{ next.num }} →</button>
    </div>
  </template>
  <template v-else-if="showExercises && a.sub === 'ex'">
    <p class="small muted" style="text-align: center">
      Tap a question to see the answer. Tap ✓ to mark the exercise as complete.
    </p>
    <div v-for="(ex, i) in t.ex" :key="i" class="card ex">
      <h3>
        <span class="t">{{ ex.t }}</span
        ><button
          class="heart"
          :class="{ on: done[i] }"
          data-act="exDone"
          aria-label="Toggle completion"
          @click="mark(i)"
        >
          ✓
        </button>
      </h3>
      <div class="note" v-if="ex.note">{{ ex.note }}</div>
      <div class="row" style="margin: 4px 0 6px">
        <button class="btn sm ghost" @click="expand(i)">
          {{ all(i) ? 'Hide answers' : 'Show all answers' }}
        </button>
      </div>
      <div
        v-for="(item, j) in ex.items"
        :key="j"
        class="it"
        :class="{ open: revealed.has(i + '-' + j) }"
        @click="toggle(i + '-' + j)"
      >
        <div class="q">
          <span class="n">{{ item.n }}</span
          ><span>{{ item.q }}</span
          ><span class="peek">Answer ▾</span>
        </div>
        <div class="a">
          {{ item.a }}
          <button class="find" v-if="item.f" @click.stop="find(item.f)">Find in text</button>
        </div>
      </div>
    </div>
  </template>
  <template v-else>
    <div v-for="list in t.words" :key="list.t" class="card">
      <h3>{{ list.t }}</h3>
      <div class="row" style="margin-bottom: 6px">
        <button class="btn sm" @click="add(list.items)">Add all to My words</button>
      </div>
      <ul class="wl">
        <li v-for="pair in list.items" :key="pair[0]">
          <span class="de"
            >{{ pair[0] }}<span class="ru">{{ pair[1] }}</span></span
          ><button
            class="star"
            :class="{ on: has(pair[0]) }"
            @click="add([pair])"
            aria-label="Add to My words"
          >
            ★
          </button>
        </li>
      </ul>
    </div>
  </template>
</template>
<style scoped>
.bookbar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 10px;
  position: sticky;
  top: calc(64px + env(safe-area-inset-top));
  z-index: 10;
}
.bookbar img {
  border-radius: 8px;
  flex: none;
}
.name {
  flex: 1;
  min-width: 0;
  font-weight: 700;
  font-size: 0.95rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mini {
  display: flex;
  gap: 4px;
  flex: none;
}
.mini button {
  padding: 5px 10px;
  border-radius: 6px;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--muted);
}
.mini button.on {
  background: var(--soft);
  color: var(--accent);
}
</style>
