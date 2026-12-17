import { neon } from '@neondatabase/serverless'
import { handle, repository } from '../server/chapters.js'
let run
export default function chapters(req, res) {
  return handle(req, res, process.env, (...args) => {
    run ??= repository(neon(process.env.DATABASE_URL))
    return run(...args)
  })
}
