// Who Party Treasure is open to (04mpl.8, 521-architect admin-app.md §3). This decides
// only what the page shows: the API checks each token itself.
import { createAccess } from '@521studios/access'
import { config } from './config.js'

export const access = createAccess({ app: 'party-treasure', authority: config.authority })

// What to show this person: { seen, invite? }, as <ClosedPage> takes them. Never throws.
// Someone it's closed to may still play in a Let's Roll game that uses it: ask() (POST
// /access) lets them in. Not with an invite link, whose own page comes first, nor while
// acting as someone, whose token can't be renewed either.
export async function enter({ access, getToken, refresh, ask, acting, join }) {
  const unknown = (seen) => ({ seen: { ...seen, state: 'unknown' } })
  let token
  try {
    token = await getToken()
  } catch {
    return unknown(access.checking)
  }
  if (!token) return { seen: await access.check() }
  const who = { token, refresh: acting ? undefined : refresh }
  const seen = await access.check(who)
  if (seen.state !== 'closed' || acting || join) return { seen }
  try {
    const answer = (await ask())?.access
    if (answer === 'no') return { seen }
    if (answer === 'refused') return { seen, invite: 'refused' }
    const now = answer === 'yes' ? await access.check(who) : seen
    return now.state === 'open' ? { seen: now } : unknown(seen)
  } catch (e) {
    return e?.body?.error === 'invite_failed' ? { seen, invite: 'failed' } : unknown(seen)
  }
}
