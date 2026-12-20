import { neon } from '@neondatabase/serverless'
import { repository } from '../server/chapters.js'
import { coverRepository, handleCovers } from '../server/covers.js'
let sql, chapters, covers
export default function coversApi(req, res) {
  sql ??= neon(process.env.DATABASE_URL)
  chapters ??= repository(sql)
  covers ??= coverRepository(sql)
  return handleCovers(req, res, process.env, covers, () => chapters('list'))
}
