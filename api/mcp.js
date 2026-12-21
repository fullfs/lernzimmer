import { neon } from '@neondatabase/serverless'
import { repository } from '../server/chapters.js'
import { coverRepository } from '../server/covers.js'
import { choiceRepository } from '../server/choices.js'
import { tokens } from '../server/oauth.js'
import { handleMcp } from '../server/mcp.js'
import { eventRepository } from '../server/events.js'
let sql, run, covers, choices, events
const db = () => (sql ??= neon(process.env.DATABASE_URL))
export default function mcp(req, res) {
  return handleMcp(
    req,
    res,
    (...args) => (run ??= repository(db()))(...args),
    async () => {
      const token = /^Bearer ([\w-]{43})$/i.exec(req.headers.authorization ?? '')?.[1]
      return !!token && tokens().valid(token)
    },
    (...args) => (covers ??= coverRepository(db()))(...args),
    (...args) => (choices ??= choiceRepository(db()))(...args),
    (...args) => (events ??= eventRepository(db()))(...args),
  )
}
