import { oauth, tokens } from '../server/oauth.js'
export default function handle(req, res) {
  const secret = process.env.CONTENT_SECRET
  return oauth(req, res, secret !== process.env.SYNC_SECRET ? secret : null, tokens)
}
