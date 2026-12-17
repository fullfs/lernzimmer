<script setup lang="ts">
import { computed, ref } from 'vue'
import { useApp, lessons } from '../store'
import { useLesson } from '../lesson'
import { speak, canSpeak } from '../utils'
import German from './German.vue'
import Entry from './Entry.vue'
const a = useApp()
const { session: s, st, config: v, left, due, fresh, start, reveal, answer } = useLesson()
const cur = computed(() => s.value?.cur)
const known = computed(() => a.cards.filter((c) => st(c)?.[0] >= 3).length)
const hard = computed(() =>
  a.cards
    .filter((c) => st(c)?.[2] >= 2)
    .sort((a, b) => st(b)[2] - st(a)[2])
    .slice(0, 8),
)
const groups = computed(() =>
  [...new Set(a.cards.map((c) => c.l))]
    .sort((a, b) => a - b)
    .map((l) => {
      const cards = a.cards.filter((c) => c.l === l)
      return { l, percent: (cards.filter(st).length * 100) / cards.length }
    }),
)
const mine = computed(() => Object.entries(a.data.words).reverse())
const de = ref(''),
  ru = ref(''),
  ex = ref('')
function add() {
  if (a.add({ de: de.value, ru: ru.value, ex: ex.value, src: 'вручную' })) {
    de.value = ru.value = ex.value = ''
    a.notify('Добавлено')
  }
}
function remove(id: string) {
  if (confirm('Удалить слово из «Моих слов»?')) a.remove(id)
}
function toggle(l: number) {
  v.value.off = v.value.off.includes(l) ? v.value.off.filter((x) => x !== l) : v.value.off.concat(l)
}
const pos: Record<string, string> = {
  n: 'существительное',
  v: 'глагол',
  a: 'прилагательное',
  d: 'наречие',
  p: 'выражение',
  x: 'служебное слово',
}
const options = [
  ['perDay', 'Новых слов в день', [5, 10, 15, 20, 30]],
  ['len', 'Карточек за урок', [10, 20, 30]],
] as const
const rates = [
  ['no', 'Не помню'],
  ['mid', 'С трудом'],
  ['yes', 'Помню'],
] as const
</script>
<template>
  <div>
    <template v-if="!s">
      <h2>Слова</h2>
      <div class="card">
        <div class="counts">
          <div class="c">
            <b>{{ due.length }}</b
            ><span>повторить</span>
          </div>
          <div class="c">
            <b>{{ Math.min(left, fresh.length) }}</b
            ><span>новых</span>
          </div>
          <div class="c">
            <b>{{ known }}</b
            ><span>выучено</span>
          </div>
        </div>
        <div class="row" style="margin-top: 12px">
          <button
            class="btn"
            data-act="startS"
            :disabled="!due.length && (!left || !fresh.length)"
            @click="start()"
          >
            Начать урок</button
          ><button v-if="!left && fresh.length" class="btn ghost" @click="start(5)">+5 новых</button>
        </div>
        <p class="small muted" style="margin: 10px 0 0">
          Урок — до {{ v.len }} карточек. Новые слова берутся вперемешку из включённых групп; сначала
          узнаёшь немецкое слово, а когда оно закрепится, вспоминаешь его по русскому переводу.
        </p>
      </div>
      <div class="card" v-if="hard.length">
        <h3>Трудные слова</h3>
        <ul class="hard">
          <li v-for="c in hard" :key="c.id">
            <span><German :text="c.de" /></span><span class="ru">{{ c.ru }}</span>
          </li>
        </ul>
      </div>
      <div class="card">
        <details data-det="mine">
          <summary>Мои слова ({{ mine.length }})</summary>
          <div class="field" style="margin-top: 10px">
            <input
              id="nwDe"
              v-model="de"
              placeholder="Wort, напр. die Brücke"
              autocapitalize="off"
            /><input id="nwRu" v-model="ru" placeholder="перевод" /><input
              id="nwEx"
              v-model="ex"
              placeholder="пример (не обязательно)"
            />
          </div>
          <button class="btn sm" data-act="addMine" @click="add">Добавить</button>
          <ul class="wl" style="margin-top: 8px">
            <li v-for="[id, w] in mine" :key="id">
              <span class="de"
                ><German :text="w.de" /><span class="ru">{{ w.ru }}</span></span
              ><button class="star on" aria-label="Удалить" @click="remove(id)">×</button>
            </li>
          </ul>
        </details>
      </div>
      <div class="card">
        <details data-det="groups">
          <summary>Группы слов</summary>
          <p class="small muted">
            Выключенные группы не попадают в уроки и тренажёры рода и множественного числа.
          </p>
          <div class="lesson" v-for="{ l, percent } in groups" :key="l">
            <span class="nm"
              ><small>{{ l === 60 ? '' : 'L' + l }}</small
              >{{ lessons[l] }}
              <div class="bar"><i :style="{ width: percent + '%' }" /></div></span
            ><button
              class="tog"
              :class="{ on: !v.off.includes(l) }"
              :aria-label="lessons[l]"
              @click="toggle(l)"
            />
          </div>
        </details>
      </div>
      <div class="card">
        <details data-det="vset">
          <summary>Настройки урока</summary>
          <div class="opt" v-for="[key, title, values] in options" :key="key">
            <span>{{ title }}</span>
            <div class="pills">
              <button v-for="n in values" :key="n" :class="{ on: v[key] === n }" @click="v[key] = n">
                {{ n }}
              </button>
            </div>
          </div>
          <div class="opt">
            <span>Вписывать немецкое слово</span
            ><button class="tog" :class="{ on: v.typing }" @click="v.typing = !v.typing" />
          </div>
          <div class="opt">
            <span>Порядок новых слов</span>
            <div class="pills">
              <button
                v-for="(label, key) in { rand: 'вперемешку', ord: 'по порядку' }"
                :key="key"
                :class="{ on: v.mix === key }"
                @click="v.mix = key"
              >
                {{ label }}
              </button>
            </div>
          </div>
        </details>
      </div></template
    >
    <template v-else-if="cur">
      <div class="prog">
        <button class="back" data-act="endS" @click="s = undefined">✕</button>
        <div class="bar"><i :style="{ width: Math.min(100, (s.done * 100) / s.limit) + '%' }" /></div>
        <span>{{ s.done }}/{{ s.limit }}</span>
      </div>
      <div class="tcard">
        <div class="tags">
          <span class="chip acc" v-if="!st(cur) && !s.retry">новое</span
          ><span class="chip">{{ lessons[cur.l] }}</span
          ><span class="chip">{{ pos[cur.p] }}</span
          ><span v-if="s.retry" class="chip">ещё раз</span>
        </div>
        <template v-if="s.mode === 'de'"
          ><div class="prompt de"><German :text="cur.de" /></div>
          <div class="forms" v-if="cur.f && !s.back">{{ cur.f }}</div></template
        >
        <template v-else
          ><div class="prompt">{{ cur.ru }}</div>
          <div class="hintline" v-if="s.syn">
            «{{ s.syn }}» тоже так переводится — а здесь другое слово.
          </div></template
        >
        <template v-if="!s.back"
          ><Entry
            v-if="s.mode === 'ru' && v.typing && cur.p !== 'p'"
            :key="s.syn"
            :labels="['по-немецки…']"
            @answer="reveal($event[0])"
            @skip="reveal('—')"
          />
          <div v-else class="entry">
            <button class="btn" data-act="show" @click="reveal()">Показать ответ</button>
          </div></template
        >
        <template v-else
          ><div class="ans">
            <div v-if="s.result" class="verdict" :class="s.result">
              {{
                s.result === 'ok'
                  ? 'Верно!'
                  : s.result === 'half'
                    ? 'Почти: проверь артикль'
                    : 'Твой ответ: '
              }}<s v-if="s.result === 'bad'">{{ s.typed }}</s>
            </div>
            <div class="big" v-if="s.mode === 'ru'"><German :text="cur.de" /></div>
            <div v-else class="ruback" style="font-size: 1.25rem; font-weight: 600">{{ cur.ru }}</div>
            <div v-if="cur.f || cur.pl" class="forms">
              {{ [cur.f, cur.pl ? 'мн. ' + cur.pl : ''].filter(Boolean).join(' · ') }}
            </div>
            <div v-if="cur.ex" class="exs">{{ cur.ex }}</div>
            <div v-if="canSpeak">
              <button class="btn sm ghost" @click="speak(cur.de)">Озвучить</button>
            </div>
          </div>
          <div class="rate">
            <button
              v-for="[key, label] in rates"
              :key="key"
              :class="key"
              data-act="rate"
              :data-r="key"
              @click="answer(key)"
            >
              {{ label }}
            </button>
          </div></template
        >
      </div>
    </template>
    <div class="card end" v-else>
      <h2 style="margin: 6px 0">Gut gemacht!</h2>
      <p>
        Новых слов: <b>{{ s.stats.nw }}</b> · повторено: <b>{{ s.stats.rev }}</b
        ><template v-if="s.stats.no">
          · забыто: <b>{{ s.stats.no }}</b></template
        >
      </p>
      <div class="row" style="justify-content: center">
        <button class="btn" @click="start()">Ещё урок</button
        ><button class="btn ghost" @click="s = undefined">Готово</button>
      </div>
    </div>
  </div>
</template>
