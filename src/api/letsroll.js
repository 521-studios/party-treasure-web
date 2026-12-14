// Client for lets-roll's /api/v1 (campaigns/membership). Unlike party-treasure-api
// (fronted by CloudFront OAC, which forces the bearer into X-Access-Token), lets-roll
// is called CROSS-ORIGIN at its own host (config.letsRollURL), so the bearer rides in a
// normal `Authorization: Bearer` header. lets-roll CORS allows *.521studios.com.
import { config } from '../config.js'
import { getToken } from './token.js'

export class LetsRollError extends Error {
  constructor(status, body) {
    super(`lets-roll request failed: ${status}`)
    this.name = 'LetsRollError'
    this.status = status
    this.body = body
  }
}

// Pure: the cross-origin auth header. Exported for unit testing.
export function letsRollHeaders(token) {
  return token ? { Authorization: `Bearer ${token}` } : {}
}

async function parseBody(res) {
  const text = await res.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

// Authenticated GET against lets-roll's /api/v1.
async function letsRollGet(path, { tokenProvider = getToken, fetchImpl = fetch } = {}) {
  const token = await tokenProvider()
  const res = await fetchImpl(`${config.letsRollURL}/api/v1${path}`, {
    headers: { Accept: 'application/json', ...letsRollHeaders(token) },
  })
  if (!res.ok) throw new LetsRollError(res.status, await parseBody(res))
  return parseBody(res)
}

// GET /api/v1/games -> [{ id, name, gm_user_id, am_gm }]
export const fetchGames = (opts) => letsRollGet('/games', opts)

// GET /api/v1/games/{id}/members -> [{ user_id, principal_id, username, character_id, character_name }]
// The party roster: maps item/balance owners ("CHARACTER#<id>") to names, and to the
// viewer's own characters (principal_id or user_id === the OIDC sub; see isMine in treasure.js).
export const fetchMembers = (gameID, opts) =>
  letsRollGet(`/games/${encodeURIComponent(gameID)}/members`, opts)
