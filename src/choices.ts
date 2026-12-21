import { reactive, watch } from 'vue'
import { connected, resumeRevision, syncKey } from './sync'

// The reader's answers for the sync profile, by "chapter/choice". The server
// accepts one answer per choice; only the content key can reset it.
const endpoint = 'https://lernzimmer-xi.vercel.app/api/choices'
const storeName = 'lz.choices'
export const chosen = reactive<Record<string, string>>({})
// The writer's message under an answered choice, by "chapter/choice".
export type Status = {
  de: string
  en: string
  state: 'working' | 'success' | 'failure'
  // Word translations for the message, as in a chapter glossary.
  glossary?: { de: string; en: string; forms?: string[] }[]
}
const statuses = reactive<Record<string, Status>>({})
const statusName = 'lz.choices.status'
const id = (chapter: string, choice: string) => chapter + '/' + choice
function show(answers: Record<string, string>, messages?: Record<string, Status>) {
  for (const k of Object.keys(chosen)) delete chosen[k]
  Object.assign(chosen, answers)
  localStorage.setItem(storeName, JSON.stringify(answers))
  if (!messages) return
  for (const k of Object.keys(statuses)) delete statuses[k]
  Object.assign(statuses, messages)
  localStorage.setItem(statusName, JSON.stringify(messages))
}
export async function refreshChoices() {
  const key = syncKey()
  if (!key || import.meta.env.DEV) return
  try {
    const res = await fetch(endpoint, {
      headers: { Authorization: 'Bearer ' + key },
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) return
    const rows: { chapter: string; choice: string; option: string; status?: Status | null }[] =
      await res.json()
    show(
      Object.fromEntries(rows.map((r) => [id(r.chapter, r.choice), r.option])),
      Object.fromEntries(rows.flatMap((r) => (r.status ? [[id(r.chapter, r.choice), r.status]] : []))),
    )
  } catch {}
}
export const answerOf = (chapter: string, choice: string) => chosen[id(chapter, choice)]
export const statusOf = (chapter: string, choice: string): Status | undefined =>
  statuses[id(chapter, choice)]
// 'taken' means another device answered first; its answer is shown instead.
export async function choose(chapter: string, choice: string, option: string) {
  if (import.meta.env.DEV) {
    show({ ...chosen, [id(chapter, choice)]: option })
    return 'ok'
  }
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + syncKey(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ chapter, choice, option }),
      signal: AbortSignal.timeout(15000),
    })
    if (res.status === 201) {
      show({ ...chosen, [id(chapter, choice)]: option })
      return 'ok'
    }
    if (res.status === 409) {
      const { option: recorded } = await res.json()
      if (recorded) show({ ...chosen, [id(chapter, choice)]: recorded })
      return 'taken'
    }
  } catch {}
  return 'error'
}
export function startChoices() {
  try {
    Object.assign(chosen, JSON.parse(localStorage.getItem(storeName) ?? '{}'))
    Object.assign(statuses, JSON.parse(localStorage.getItem(statusName) ?? '{}'))
  } catch {}
  // A different sync profile has different answers.
  watch(connected, (on) => (on ? void refreshChoices() : show({}, {})))
  watch(resumeRevision, () => void refreshChoices())
}
