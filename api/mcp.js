import { neon } from '@neondatabase/serverless'
import { repository } from '../server/chapters.js'
import { tokens } from '../server/oauth.js'
import { handleMcp } from '../server/mcp.js'
let run
export default function mcp(req, res) {
  return handleMcp(
    req,
    res,
    (...args) => {
      run ??= repository(neon(process.env.DATABASE_URL))
      return run(...args)
    },
    async () => {
      const token = /^Bearer ([\w-]{43})$/i.exec(req.headers.authorization ?? '')?.[1]
      return !!token && tokens().valid(token)
    },
  )
}
