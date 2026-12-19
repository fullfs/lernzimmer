import { nextTick, watch } from 'vue'
import { book } from './content'
import { useApp, type Tab, type Translation } from './store'

type Screen = {
  tab: Tab
  chapter: string | null
  series?: string | null
  sub: 'read' | 'voc' | 'ex'
  settings: boolean
  practice: boolean
  sheet: boolean
}
type Entry = {
  screen: Screen
  parent?: Screen
  y: number
  translation?: Omit<Translation, 'target'>
}
const library: Screen = {
  tab: 'texts',
  chapter: null,
  series: null,
  sub: 'read',
  settings: false,
  practice: false,
  sheet: false,
}
function same(left: Screen | undefined, right: Screen) {
  return (
    left?.tab === right.tab &&
    left.chapter === right.chapter &&
    (left.series ?? null) === (right.series ?? null) &&
    left.sub === right.sub &&
    left.settings === right.settings &&
    left.practice === right.practice &&
    left.sheet === right.sheet
  )
}

// Keep the URL unchanged so the standalone file and the offline PWA use the same history.
export function installNavigation() {
  const a = useApp()
  function screen(): Screen {
    return {
      tab: a.tab,
      chapter: a.chapter,
      series: a.series,
      sub: a.sub,
      settings: a.settings,
      practice: a.tab === 'words' ? a.inLesson : a.tab === 'drills' && a.inDrill,
      sheet: !!a.sheet,
    }
  }
  function update(entry: Entry, push = false) {
    const state = { lernzimmer: entry }
    if (push) history.pushState(state, '')
    else history.replaceState(state, '')
  }
  function snapshot(next: Screen): Entry {
    // DOM references used for highlighting cannot be stored in history.
    const translation = a.sheet
      ? JSON.parse(JSON.stringify(a.sheet, (key, v) => (key === 'target' ? undefined : v)))
      : undefined
    return { screen: next, y: window.scrollY, translation }
  }
  let current: Entry = history.state?.lernzimmer ?? { screen: library, y: 0 }
  const practiceAvailable = new Set<Tab>()
  function restore(entry: Entry) {
    current = entry
    const dest = entry.screen
    a.chapter = book(dest.chapter)?.id ?? null
    a.series = dest.series ?? null
    a.sub = dest.sub
    a.tab = dest.tab
    a.settings = dest.settings
    if (dest.tab === 'words') a.inLesson = dest.practice && practiceAvailable.has(dest.tab)
    if (dest.tab === 'drills') a.inDrill = dest.practice && practiceAvailable.has(dest.tab)
    a.sheet = entry.translation ?? null
    if (!same(dest, screen())) {
      current = { ...entry, screen: screen() }
      update(current)
    }
    nextTick(() => {
      if (!a.reading) window.scrollTo(0, entry.y)
    })
  }
  if (history.state?.lernzimmer) {
    restore(current)
  } else {
    update(current)
    // A cold start may reopen the last chapter directly. Give it a library parent.
    if (a.chapter) {
      current = { ...snapshot(screen()), parent: library }
      update(current, true)
    }
  }
  let reversing = false
  function sync() {
    if (reversing) return
    const next = screen()
    if (next.practice) practiceAvailable.add(next.tab)
    if (same(current.screen, next)) {
      if (next.sheet) {
        current = { ...snapshot(next), parent: current.parent }
        update(current)
      }
      return
    }
    const old = current.screen
    // Closing an overlay or leaving a session should consume its entry.
    if (
      same(current.parent, next) &&
      (old.sheet ||
        old.settings ||
        (old.practice && !next.practice) ||
        (old.tab === 'texts' && old.chapter && !next.chapter) ||
        (old.tab === 'texts' && old.series && !next.series && !next.chapter))
    ) {
      reversing = true
      history.back()
      return
    }
    const replace = old.sheet || (old.settings && !next.settings)
    if (!replace) update({ ...current, y: window.scrollY })
    current = { ...snapshot(next), parent: replace ? current.parent : old }
    update(current, !replace)
  }
  // Batch Pinia changes from the same click before Vue replaces the previous screen.
  watch([screen, () => a.sheet], sync)
  window.addEventListener('popstate', (event) => {
    const entry: Entry | undefined = event.state?.lernzimmer
    if (!entry) return
    if (reversing) {
      reversing = false
      current = entry
      if (!same(entry.screen, screen())) sync()
      else if (!a.reading) window.scrollTo(0, entry.y)
      return
    }
    restore(entry)
  })
}
