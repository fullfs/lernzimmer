<script setup lang="ts">
import { ref, computed } from 'vue'
import { useApp, base, lessons, type Word } from '../store'
import { books, G, glossIdx } from '../content'
import { bare, norm } from '../utils'
import vocab from '../data/vocab.json'
import Links from './Links.vue'
const a = useApp(),
  query = ref('')
const fold = (s: string) =>
  norm(bare(s.toLowerCase())).replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u')
const items = computed(() => {
  const list: Word[] = G.e.map(([de, ru]) => ({ de, ru, src: 'From texts' }))
  for (const c of base)
    list.push({
      ...c,
      src: lessons[c.l],
      f: [c.f, c.pl ? 'pl. ' + c.pl : ''].filter(Boolean).join(' · '),
    })
  for (const [de, pres, past, perf, ru] of vocab.verbs)
    list.push({ de, ru, f: [pres, past, perf].join(' · '), src: 'Irregular verbs' })
  for (const t of books) {
    for (const [de, ru] of t.glossary ?? []) list.push({ de, ru, src: t.series + ' ' + t.num })
    for (const wl of t.words || [])
      for (const [de, ru] of wl.items) list.push({ de, ru, src: t.series + ' ' + t.num })
  }
  for (const w of Object.values(a.data.words)) list.push({ ...w, src: 'My words' })
  return list.map((it) => ({ it, k: fold(it.de), kr: it.ru.toLowerCase() }))
})
const results = computed(() => {
  const q = query.value.trim()
  if (!q) return []
  const key = fold(q)
  const exact = G.e[glossIdx(q)]?.[0]
  function rank(text: string, query: string) {
    if (!query) return Infinity
    const index = text.indexOf(query)
    if (index < 0) return Infinity
    const score = index === 0 ? (text === query ? 0 : 1) : /\p{L}/u.test(text[index - 1]) ? 3 : 2
    return score + text.length / 1000
  }
  const matches = items.value
    .flatMap(({ it, k, kr }) => {
      const score = exact === it.de ? -1 : Math.min(rank(k, key), rank(kr, q.toLowerCase()))
      return Number.isFinite(score) ? [{ it, score }] : []
    })
    .sort((a, b) => a.score - b.score || Number(!!b.it.f) - Number(!!a.it.f))
  const seen = new Set()
  return matches
    .map((m) => m.it)
    .filter((it) => {
      const k = it.de + '|' + it.ru
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
    .slice(0, 60)
})
</script>
<template>
  <div>
    <h2>Dictionary</h2>
    <div class="search">
      <input
        id="dq"
        type="search"
        v-model="query"
        placeholder="German or English word…"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
      />
    </div>
    <div id="dres">
      <div class="empty" v-if="!query.trim()">
        <p class="muted">
          Enter a German or English word.<br />For umlauts, you can type <b>ae</b>, <b>oe</b>, <b>ue</b>.
        </p>
      </div>
      <template v-else>
        <div v-if="results.length" class="card">
          <div
            class="res"
            data-act="dres"
            v-for="it in results"
            :key="it.de + it.ru"
            @click="a.sheet = it"
          >
            <div class="src">{{ it.src }}</div>
            <div class="de">{{ it.de }}</div>
            <div class="ru">{{ it.ru }}</div>
          </div>
        </div>
        <div v-else class="empty"><p class="muted">No matches in the dictionary.</p></div>
        <Links
          :query="query.trim()"
          :english="
            !!results[0]?.ru.toLowerCase().includes(query.trim().toLowerCase()) &&
            glossIdx(query.trim()) < 0
          "
      /></template>
    </div>
  </div>
</template>
