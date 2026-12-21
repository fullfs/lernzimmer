import { neon } from '@neondatabase/serverless'
import { repository } from '../server/chapters.js'
import { choiceRepository, handleChoices } from '../server/choices.js'
import { eventRepository, emitChoice } from '../server/events.js'
let sql, chapters, choices, events
export default function choicesApi(req, res) {
  sql ??= neon(process.env.DATABASE_URL)
  chapters ??= repository(sql)
  choices ??= choiceRepository(sql)
  events ??= eventRepository(sql)
  return handleChoices(req, res, process.env, choices, chapters, (data) => emitChoice(data, events))
}
