<script setup lang="ts">
import { computed, ref, onBeforeUnmount } from 'vue'
import { useApp } from '../store'
import { books } from '../content'
import { norm, shuffle, today } from '../utils'
import vocab from '../data/vocab.json'
import German from './German.vue'
import Entry from './Entry.vue'
const a = useApp()
interface Question {
  id: string
  de: string
  ru: string
  f: string
  answers: string[]
  options?: string[]
  prompt?: string
}
interface Drill {
  type: string
  name: string
  what: string
  em: string
  n: number
  pool: Question[]
  known: number
}
// Built-in verbs first, then verbs published with chapters. The infinitive is the progress key.
const verbs = computed(() => {
  const list = [
    ...vocab.verbs.map(([de, pres, prat, perf, ru]) => ({ de, pres, prat, perf, en: ru })),
    ...books.flatMap((b) => b.drills?.verbs ?? []),
  ]
  const seen = new Set<string>()
  return list
    .filter((v) => !seen.has(v.de) && !!seen.add(v.de))
    .map((v) => ({ id: v.de, de: v.de, ru: v.en, f: '', answers: [v.pres, v.prat, v.perf] }))
})
const article = /^(der|die|das) /
const drills = computed(() => {
  // Built-in and own words, then chapter drill nouns, then nouns from chapter word lists.
  const nouns: { id: string; de: string; ru: string; f: string; pl: string }[] = [
    ...a.cards
      .filter((c) => !a.data.vset.off.includes(c.l) && c.p === 'n' && article.test(c.de))
      .map((c) => ({ id: c.id, de: c.de, ru: c.ru, f: c.f || '', pl: c.pl })),
    ...books.flatMap((b) =>
      (b.drills?.nouns ?? []).map((n) => ({ id: n.de, de: n.de, ru: n.en, f: '', pl: n.pl ?? '' })),
    ),
    ...books.flatMap((b) =>
      (b.words ?? []).flatMap((w) =>
        w.items
          .filter(([de]) => article.test(de))
          .map(([de, en]) => ({ id: de, de, ru: en, f: '', pl: '' })),
      ),
    ),
  ]
  const seen = new Set<string>()
  const gender = nouns
    .filter((c) => {
      const name = c.de.slice(4)
      if (!/^[A-ZÄÖÜ]/.test(name) || name.includes(' / ') || seen.has(name)) return false
      seen.add(name)
      return true
    })
    .map((c) => ({ ...c, answers: [c.de.slice(0, 3)], options: ['der', 'die', 'das'] }))
  const plurals = new Set<string>()
  const plural = nouns
    .filter((c) => c.pl && !plurals.has(c.de) && !!plurals.add(c.de))
    .map((c) => ({ ...c, answers: [c.pl] }))
  return [
    {
      type: 'v',
      name: 'Irregular verb forms',
      what: 'Infinitive → Präsens (er), Präteritum, Perfekt.',
      n: 10,
      em: 'V',
      pool: verbs.value,
    },
    {
      type: 'vr',
      name: 'Identify the verb',
      what: 'Choose the infinitive from the Präteritum or Perfekt form.',
      n: 15,
      em: 'V?',
      pool: verbs.value.filter((v) => !['sein', 'haben', 'werden'].includes(v.de)),
    },
    {
      type: 'g',
      name: 'Noun gender',
      what: 'Choose der, die or das for each noun.',
      n: 20,
      em: 'Art.',
      pool: gender,
    },
    {
      type: 'p',
      name: 'Plural forms',
      what: 'Write the plural of each noun.',
      n: 15,
      em: 'Pl.',
      pool: plural,
    },
  ]
    .filter((d) => d.pool.length)
    .map((d) => ({
      ...d,
      known: d.pool.filter((it) => a.data.drills[d.type]?.[it.id]?.[0] >= 2).length,
    }))
})
const drill = ref<Drill>(),
  items = ref<Question[]>([]),
  index = ref(0),
  wrong = ref<Question[]>([]),
  given = ref<string[]>([]),
  checks = ref<boolean[]>([])
const q = computed(() => items.value[index.value])
const ok = computed(() => checks.value.every(Boolean))
const back = computed(() => checks.value.length > 0)
const labels = ['er … (Präsens)', 'er … (Präteritum)', 'er … (Perfekt: hat/ist …)']
let timer = 0
function stop() {
  clearTimeout(timer)
  a.inDrill = false
  window.scrollTo(0, 0)
}
onBeforeUnmount(() => clearTimeout(timer))
function start(d: Drill) {
  stop()
  a.inDrill = true
  drill.value = d
  const rec = a.data.drills[d.type] || {}
  const scored = d.pool.map((it) => {
    const r = rec[it.id]
    return { it, score: (r ? r[1] * 2 - r[0] * 1.5 : 1) + Math.random() * 2 }
  })
  items.value = shuffle(
    scored
      .sort((a, b) => b.score - a.score)
      .slice(0, d.n)
      .map(({ it }) => {
        if (d.type !== 'vr') return it
        const others = shuffle(verbs.value.filter((v) => v.de !== it.de))
          .slice(0, 3)
          .map((v) => v.de)
        return {
          ...it,
          prompt: 'er ' + it.answers[Math.random() < 0.5 ? 1 : 2].replace(/\s*\(.*\)/, ''),
          options: shuffle([it.de, ...others]),
        }
      }),
  )
  index.value = 0
  wrong.value = []
  given.value = []
  checks.value = []
}
function next() {
  clearTimeout(timer)
  index.value++
  given.value = []
  checks.value = []
  if (a.inDrill && a.tab === 'drills' && !a.settings) window.scrollTo(0, 0)
}
function submit(values: string[]) {
  if (back.value || !q.value) return
  const d = drill.value!,
    item = q.value
  given.value = [...values]
  if (d.type === 'vr') checks.value = [values[0] === item.de]
  else if (d.type === 'p')
    checks.value = [
      item.answers[0]
        .split(' / ')
        .some((s) => norm(s.replace(/^die /, '')) === norm((values[0] || '').replace(/^die /i, ''))),
    ]
  else if (d.type === 'g') checks.value = [values[0] === item.answers[0]]
  else
    checks.value = item.answers.map((w, i) =>
      formAlts(w).includes(norm((values[i] || '').replace(/^(er|sie|es)\s+/i, ''))),
    )
  const rec = (a.data.drills[d.type] ??= {})
  const [correct = 0, miss = 0] = rec[item.id] || []
  rec[item.id] = [ok.value ? correct + 1 : 0, miss + Number(!ok.value), today()]
  if (!ok.value) wrong.value.push(item)
  else if (item.options) timer = window.setTimeout(next, 900)
}
const GEN_RULES: [RegExp, string, string][] = [
  [/(ung|heit|keit|schaft|ion|tät|ik|ie|ur|ei)$/, 'die', 'The suffix -$1 indicates a feminine noun.'],
  [/(chen|lein|zeug|ment|um)$/, 'das', 'The ending -$1 indicates a neuter noun.'],
  [/(ling|ist|ent|or|ismus)$/, 'der', 'The ending -$1 indicates a masculine noun.'],
]
function genderTip(c: Question) {
  const art = c.de.slice(0, 3),
    noun = c.de.slice(4)
  for (const [re, g, text] of GEN_RULES) {
    const m = noun.match(re)
    if (m && g === art) return text.replace('$1', m[1])
  }
  if (/in$/.test(noun) && art === 'die' && /-nen/.test(c.f))
    return 'The suffix -in is feminine. Add -nen for the plural.'
  if (/e$/.test(noun) && art === 'die') return 'Most nouns ending in -e are feminine.'
  return ''
}
function formAlts(s: string) {
  const out = new Set<string>()
  const base = s.replace(/\s*\(.*?\)/g, '').trim()
  out.add(norm(base))
  const aux = (base.match(/^(hat|ist)\s/) || [])[0] || ''
  for (const m of s.matchAll(/\(([^)]*)\)/g)) {
    for (let p of m[1].split(/[,;]/)) {
      p = p.replace(/^auch:\s*/, '').trim()
      if (!p) continue
      if (aux && !/^(hat|ist)\s/.test(p) && /^ge|^[a-zäöü]+$/.test(p)) p = aux + p
      out.add(norm(p))
    }
  }
  return [...out]
}
</script>
<template>
  <div>
    <template v-if="!a.inDrill || !drill"
      ><h2>Drills</h2>
      <div class="tiles">
        <div class="card tile" v-for="d in drills" :key="d.type">
          <div class="em">{{ d.em }}</div>
          <div style="flex: 1; min-width: 0">
            <div class="t">{{ d.name }}</div>
            <div class="d">{{ d.what }}</div>
            <div class="bar"><i :style="{ width: (d.known * 100) / d.pool.length + '%' }" /></div>
            <div class="d">Mastered: {{ d.known }} of {{ d.pool.length }}</div>
          </div>
          <button class="btn sm" data-act="drill" :data-t="d.type" aria-label="Start" @click="start(d)">
            ▶
          </button>
        </div>
      </div></template
    >
    <template v-else-if="q">
      <div class="prog">
        <button class="back" data-act="drillsHome" @click="stop">✕</button>
        <div class="bar"><i :style="{ width: (index * 100) / items.length + '%' }" /></div>
        <span>{{ index + 1 }}/{{ items.length }}</span>
      </div>
      <div class="tcard">
        <div class="tags">
          <span class="chip acc">{{ drill.name }}</span>
        </div>
        <div class="prompt de">
          <German :text="q.prompt || (drill.type === 'g' && !back ? q.de.slice(4) : q.de)" />
        </div>
        <div class="hintline">
          {{ q.prompt ? 'Which verb is this?' : q.ru
          }}{{ drill.type === 'p' ? ' · write the plural without the article' : '' }}
        </div>
        <template v-if="q.options">
          <div class="choices" :class="{ three: drill.type === 'g' }">
            <button
              v-for="o in q.options"
              :key="o"
              :class="{
                right: back && o === (q.prompt ? q.de : q.answers[0]),
                wrong: back && !ok && o === given[0],
              }"
              @click="submit([o])"
            >
              {{ o }}
            </button>
          </div>
          <div v-if="back && q.prompt" class="verdict">
            {{ q.de }} — {{ q.ru }}<br /><span class="small">{{ q.answers.join(' · ') }}</span>
          </div>
          <div v-if="back && !q.prompt && genderTip(q)" class="verdict">
            {{ genderTip(q) }}
          </div></template
        >
        <Entry
          v-else-if="!back"
          :labels="drill.type === 'p' ? ['Plural…'] : labels"
          @answer="submit"
          @skip="submit([])"
        />
        <template v-else-if="drill.type === 'p'"
          ><div class="verdict" :class="ok ? 'ok' : 'bad'">
            {{ ok ? 'Correct!' : 'Your answer: ' }}<s v-if="!ok">{{ given[0] || '—' }}</s>
          </div>
          <div class="big">die {{ q.answers[0] }}</div></template
        >
        <div v-else class="ans">
          <div
            v-for="(answer, i) in q.answers"
            :key="i"
            class="verdict"
            :class="checks[i] ? 'ok' : 'bad'"
          >
            {{ checks[i] ? '✓' : '✗' }} {{ answer }} <s v-if="!checks[i]">{{ given[i] }}</s>
          </div>
        </div>
        <div v-if="back && (!q.options || !ok)" class="row" style="margin-top: auto">
          <button class="btn" style="flex: 1" data-act="dnext" @click="next">Next →</button>
        </div>
      </div></template
    >
    <div v-else class="card end">
      <h2 style="margin: 6px 0">
        {{
          !wrong.length ? 'Perfekt!' : wrong.length <= items.length * 0.3 ? 'Sehr gut!' : 'Weiter üben!'
        }}
      </h2>
      <p>
        {{ drill.name }}: <b>{{ items.length - wrong.length }}</b> of <b>{{ items.length }}</b>
      </p>
      <div v-if="wrong.length" class="card soft" style="text-align: left">
        <h3>Review</h3>
        <ul class="hard">
          <li v-for="it in wrong" :key="it.id">
            {{ it.de
            }}{{
              drill.type === 'g'
                ? ''
                : drill.type === 'p'
                  ? ' — die ' + it.answers[0]
                  : ': ' + it.answers.slice(1).join(', ')
            }}
          </li>
        </ul>
      </div>
      <div class="row" style="justify-content: center">
        <button class="btn" @click="start(drill)">Try again</button
        ><button class="btn ghost" @click="stop">All drills</button>
      </div>
    </div>
  </div>
</template>
