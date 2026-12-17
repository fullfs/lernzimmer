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
  const list: Word[] = G.e.map(([de, ru]) => ({ de, ru, src: 'из текстов' }))
  for (const c of base)
    list.push({
      ...c,
      src: lessons[c.l],
      f: [c.f, c.pl ? 'мн. ' + c.pl : ''].filter(Boolean).join(' · '),
    })
  for (const [de, pres, past, perf, ru] of vocab.verbs)
    list.push({ de, ru, f: [pres, past, perf].join(' · '), src: 'неправильные глаголы' })
  for (const t of books)
    for (const wl of t.words || [])
      for (const [de, ru] of wl.items) list.push({ de, ru, src: t.series + ' ' + t.num })
  for (const w of Object.values(a.data.words)) list.push({ ...w, src: 'мои слова' })
  return list.map((it) => ({ it, k: fold(it.de), kr: it.ru.toLowerCase() }))
})
const results = computed(() => {
  const q = query.value.trim()
  if (!q) return []
  const ru = /[а-яё]/i.test(q),
    key = ru ? q.toLowerCase() : fold(q)
  const exact = ru ? undefined : G.e[glossIdx(q)]?.[0]
  const matches = items.value
    .flatMap(({ it, k, kr }) => {
      const text = ru ? kr : k,
        index = text.indexOf(key)
      if (exact === it.de) return [{ it, score: -1 }]
      if (index < 0) return []
      const score = index === 0 ? (text === key ? 0 : 1) : ru && /[а-яё]/i.test(text[index - 1]) ? 3 : 2
      return [{ it, score: score + text.length / 1000 }]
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
    <h2>Словарь</h2>
    <div class="search">
      <input
        id="dq"
        type="search"
        v-model="query"
        placeholder="Wort / слово…"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
      />
    </div>
    <div id="dres">
      <div class="empty" v-if="!query.trim()">
        <p class="muted">
          Напиши слово по-немецки или по-русски.<br />Можно без умлаутов: <b>ae</b>, <b>oe</b>,
          <b>ue</b>.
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
        <div v-else class="empty"><p class="muted">В словариках приложения этого нет.</p></div>
        <Links :query="query.trim()"
      /></template>
    </div>
  </div>
</template>
