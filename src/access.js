// Who Party Treasure is open to (04mpl.8, 521-architect admin-app.md §3). This decides
// only what the page shows: the API checks each token itself.
import { createAccess } from '@521studios/access'
import { config } from './config.js'

export const access = createAccess({ app: 'party-treasure', authority: config.authority })

// What to show this person: { seen, invite? }, as <ClosedPage> takes them. Never throws.
// Someone it's closed to may still play in a Let's Roll game that uses it: ask() (POST
// /access) lets them in. Not with an invite link, whose own page comes first, nor while
// acting as someone, whose token can't be renewed either. Once they're let in, by ask() or an
// accepted invite (joined), only a new token says so, and access.check() won't renew a recent one.
export async function enter({ access, getToken, refresh, ask, acting, join, joined }) {
  const unknown = (seen) => ({ seen: { ...seen, state: 'unknown' } })
  let token
  try {
    token = await getToken()
    if (token && joined && !acting) token = await refresh()
  } catch (e) {
    console.warn('could not read the sign-in', e)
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
    const now = answer === 'yes' ? await access.check({ token: await refresh(), refresh }) : seen
    return now.state === 'open' ? { seen: now } : unknown(seen)
  } catch (e) {
    console.warn('could not ask to be let in', e)
    return shutBy(e) ? { seen, invite: shutBy(e) } : unknown(seen)
  }
}

// Which invite page an API error means, or null when it isn't about being let in.
export const shutBy = (e) => ({ invite_refused: 'refused', invite_failed: 'failed' })[e?.body?.error] ?? null

// What the page shows, from enter()'s answer (null: not answered yet). join is an invite
// link's token: its pages come before the closed page, and the join page lets people in.
export function view({ status, join, answer, checking, badLink, signedOut }) {
  const seen = answer?.seen ?? checking
  let invite = answer?.invite ?? null
  if (join && status === 'signin') invite = 'signed-out'
  else if (!invite && badLink && seen.state === 'closed') invite = 'bad'
  const joining = Boolean(join) && status === 'authed' && seen.state !== 'checking' && !invite
  let line = null
  if (signedOut && status === 'signin') line = "You're signed out of every 521 Studios app in this browser."
  else if (seen.state === 'closed' && seen.signedIn && !invite) line = "Does your Let's Roll game use Party Treasure? Open it from the app menu in that game."
  return { seen, invite, joining, line, shut: Boolean(invite) || (seen.state !== 'open' && !joining) }
}
