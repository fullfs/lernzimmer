import { neon } from '@neondatabase/serverless'
import { repository } from '../server/chapters.js'
import { choiceRepository, handleChoices } from '../server/choices.js'
let sql, chapters, choices
export default function choicesApi(req, res) {
  sql ??= neon(process.env.DATABASE_URL)
  chapters ??= repository(sql)
  choices ??= choiceRepository(sql)
  return handleChoices(req, res, process.env, choices, chapters)
}
