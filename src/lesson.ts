import { computed, ref } from 'vue'
import { useApp, type Card } from './store'
import { shuffle, today, bare, norm } from './utils'
type Retry = { card: Card; at: number; mode: string; probe?: boolean }
type Rating = 'no' | 'mid' | 'yes'
export type Status = 'learned' | 'progress' | 'hard'
// Learned after three right answers in a row, difficult after three wrong ones.
export function status(s: number[] | undefined): Status | null {
  if (!s) return null
  const run = s[5] ?? 0
  return run >= 3 ? 'learned' : run <= -3 ? 'hard' : 'progress'
}
const IV = [0, 1, 3, 7, 14, 30, 60, 120]
const alternatives = (c: Card) => c.de.split(' / ').map(norm)
const translationWords = (c: Card) =>
  c.ru
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .split(/[^\p{L}]+/u)
    .filter((w) => w.length > 3)
export function useLesson() {
  const a = useApp()
  const config = computed(() => a.data.vset)
  const st = (c: Card) => a.data.vprog[c.id]
  const active = computed(() => a.cards.filter((c) => included(c)))
  function included(c: Card) {
    const off = config.value.off
    return !off.includes(c.g) && !(off.includes('hard') && status(st(c)) === 'hard')
  }
  const fresh = computed(() => active.value.filter((c) => !st(c)))
  const due = computed(() => active.value.filter((c) => st(c) && st(c)[0] < 9 && st(c)[1] <= today()))
  const left = computed(() => Math.max(0, config.value.perDay - unknown()))
  function unknown() {
    return Object.values(a.data.vprog).filter((s) => s[3] === today() && s[0] <= 2).length
  }
  function rate(c: Card, r: Rating, retry: boolean) {
    const t = today(),
      old = st(c),
      s = old ? [...old] : [0, t, 0, t, 0]
    if (r === 'no') {
      if (old && !retry) s[2]++
      s[0] = 1
      s[1] = t + 1
    } else if (!retry) {
      s[0] = r === 'mid' ? (old ? Math.max(1, s[0]) : 2) : old ? Math.min(7, s[0] + 1) : 3
      const interval = IV[s[0]]
      s[1] = t + (interval >= 14 ? Math.round(interval * (0.9 + Math.random() * 0.2)) : interval)
    }
    // s[5] counts answers in a row: positive for I'm ready, negative for Not ready.
    const run = s[5] ?? 0
    if (r === 'yes') s[5] = Math.max(0, run) + 1
    else if (r === 'no') s[5] = Math.min(0, run) - 1
    s[4] = Math.floor(Date.now() / 1000)
    a.data.vprog[c.id] = s
  }
  function mode(c: Card) {
    const s = st(c)
    if (c.ps || !s || s[0] <= 1) return 'de'
    if (s[0] >= 5 && (parseInt(c.id.replace(/[^0-9a-f]/g, '').slice(0, 4) || '1', 16) + s[1]) % 4 === 0)
      return 'de'
    return 'ru'
  }
  function create(extra: number) {
    return {
      fresh: config.value.mix === 'rand' ? shuffle([...fresh.value]) : [...fresh.value],
      reviews: shuffle([...due.value]),
      again: [] as Retry[],
      step: 0,
      done: 0,
      newSeen: 0,
      taken: 0,
      limit: config.value.len,
      extra,
      cur: undefined as Card | undefined,
      mode: 'de',
      back: false,
      retry: false,
      typed: '',
      result: '',
      syn: '',
      // Per-lesson results for the summary screen.
      stats: {
        ready: 0,
        notReady: 0,
        fresh: [] as string[],
        reviewed: [] as string[],
        learned: [] as string[],
        hard: [] as string[],
      },
    }
  }
  const session = ref<ReturnType<typeof create>>()
  function start(extra = 0) {
    session.value = create(extra)
    a.inLesson = true
    next()
    window.scrollTo(0, 0)
  }
  function next() {
    const s = session.value!
    s.step++
    s.back = false
    s.result = ''
    s.typed = ''
    s.syn = ''
    // The lesson ends once it has had as many answers as its length.
    if (s.done >= s.limit) {
      s.cur = undefined
      return
    }
    const ready = s.again.findIndex((item) => item.at <= s.step)
    let item: Retry | undefined, card: Card | undefined
    const canLearn =
      s.fresh.length &&
      unknown() < config.value.perDay + s.extra &&
      s.newSeen < (config.value.perDay + s.extra) * 5
    if (ready >= 0) item = s.again.splice(ready, 1)[0]
    else if (s.taken < s.limit && (s.reviews.length || canLearn)) {
      if (canLearn && (!s.reviews.length || s.taken % 4 === 3)) {
        card = s.fresh.shift()
        s.newSeen++
      } else card = s.reviews.shift()
      s.taken++
    } else item = s.again.shift()
    s.cur = item?.card ?? card
    s.mode = item?.mode ?? (card ? mode(card) : 'de')
    s.retry = !!item && !item.probe
  }
  function answer(r: Rating) {
    const s = session.value!,
      c = s.cur
    if (!c || !s.back) return
    const isNew = !st(c)
    const before = status(st(c))
    const t = s.stats
    if (r === 'yes') t.ready++
    else t.notReady++
    if (isNew && !t.fresh.includes(c.id)) t.fresh.push(c.id)
    else if (!isNew && !s.retry && !t.fresh.includes(c.id) && !t.reviewed.includes(c.id))
      t.reviewed.push(c.id)
    if (isNew && s.mode === 'de' && r === 'yes' && !c.ps)
      s.again.push({ card: c, at: s.step + 3, mode: 'ru', probe: true })
    else {
      rate(c, isNew && s.mode === 'de' && r === 'mid' && !c.ps ? 'no' : r, s.retry)
      const after = status(st(c))
      if (after !== before && after === 'learned') t.learned.push(c.de)
      if (after !== before && after === 'hard') t.hard.push(c.de)
      if (r === 'no') s.again.push({ card: c, at: s.step + 4, mode: s.mode })
    }
    s.done++
    next()
    window.scrollTo(0, 0)
  }
  function reveal(typed = '') {
    const s = session.value!,
      c = s.cur!
    if (typed.trim()) {
      const given = norm(typed),
        want = alternatives(c)
      if (given && want.includes(given)) s.result = 'ok'
      else if (want.some((w) => bare(w) === bare(given) && bare(w) !== w)) s.result = 'half'
      else {
        const mine = new Set(translationWords(c))
        const other = a.cards.find(
          (o) =>
            o.id !== c.id &&
            alternatives(o).includes(given) &&
            translationWords(o).some((w) => mine.has(w)),
        )
        if (other) {
          s.syn = other.de
          a.notify('That’s a synonym. Try another word.')
          return
        }
        s.result = 'bad'
      }
      s.typed = typed.trim()
    }
    s.syn = ''
    s.back = true
  }
  return { session, st, config, left, due, fresh, start, reveal, answer }
}
