// Parties with no Let's Roll game ("stubs", 32oq): the campaign list merges them with
// lets-roll's games, their roster comes from party-treasure-api, and players join
// through the GM's invite link.

// The invite token rides in the URL fragment (`/#join=<token>`): a fragment never
// reaches a server or its logs, and the API only accepts the token in request bodies.
const JOIN = 'join'

// Pure: { token, rest } from a location hash. token is null when there is none;
// rest is the hash without it ('' when nothing is left).
export function takeJoin(hash) {
  const p = new URLSearchParams((hash || '').replace(/^#/, ''))
  const token = p.get(JOIN)
  p.delete(JOIN)
  const left = p.toString()
  return { token: token || null, rest: left ? `#${left}` : '' }
}

export const inviteURL = (origin, token) => `${origin}/#${new URLSearchParams({ [JOIN]: token })}`

// lets-roll games, then party-treasure's own parties, as one list of { id, name, am_gm, stub }.
// Ids are compared as strings: lets-roll's are integers, a stub's a ULID, so they can't collide.
export function mergeParties(games, stubs) {
  const ok = (p) => p && typeof p === 'object' && p.id != null
  return [
    ...(games || []).filter(ok).map((g) => ({ ...g, id: String(g.id), stub: false })),
    ...(stubs || []).filter((p) => ok(p) && !p.lets_roll_game_id).map((p) => ({ ...p, id: String(p.id), stub: true })),
  ]
}

// Both sources of parties; one failing still lists the other's. Never rejects.
// → { list, errors: ['<source> (<why>)', ...] }
export async function loadParties(fetchGames, listParties, errorMessage) {
  const errors = []
  const take = async (fetch, what) => {
    try {
      const v = await fetch()
      if (!Array.isArray(v)) throw new Error(`empty or malformed response from ${what}`)
      return v
    } catch (e) {
      errors.push(`${what} (${errorMessage(e)})`)
      return []
    }
  }
  const [games, stubs] = await Promise.all([take(fetchGames, 'Let’s Roll campaigns'), take(listParties, 'parties')])
  return { list: mergeParties(games, stubs), errors }
}

// The loaded list, plus any party opened (created or joined) before it arrived.
export const keepOpened = (list, current) => [...list, ...(current || []).filter((g) => !list.some((x) => x.id === g.id))]

// A stub's /characters → the roster shape treasure.js uses ({ owner, name, ... }),
// carrying the API's mine/npc/claimed so myOwners knows the viewer's own.
export function stubCharacters(list) {
  return (list || []).map((c) => ({ id: c.id, owner: c.owner, name: c.name, mine: !!c.mine, npc: !!c.npc, claimed: !!c.claimed }))
}

// An adopted party's own /characters (32oq.3) next to its lets-roll roster: npcs
// still hold things and take part; former are the characters that became lets-roll
// ones, kept only so history can still name them.
export function adoptedRows(list) {
  const rows = stubCharacters(list)
  const linked = new Set((list || []).filter((c) => c.linked_to).map((c) => c.id))
  return { npcs: rows.filter((c) => c.npc && !linked.has(c.id)), former: rows.filter((c) => linked.has(c.id)) }
}

// A lets-roll game's roster: its members plus, if it was a stub, the party's own
// rows. own is null for a game that never was one (its /characters answers 409).
export function gameRoster(members, own) {
  const { npcs, former } = adoptedRows(own)
  return { cs: [...members, ...npcs], old: former }
}

// /characters' 409 means "never a stub": no rows of its own. Anything else fails.
export const notAdopted = (e) => (e?.status === 409 ? null : Promise.reject(e))

// What a failed link says. Open trades block it; a server or network failure may
// have stopped part-way, and linking again finishes it. Other refusals (and the
// API's retryable 409s) say so themselves.
export function linkError(e, message, button = 'Link') {
  const open = e?.body?.open_trades
  if (open?.length) return `Finish the ${open.length === 1 ? 'open trade' : `${open.length} open trades`} first (accept, decline or cancel).`
  return e?.status >= 500 || !e?.status ? `${message.replace(/\.?$/, '.')} Click ${button} again to finish.` : message
}

// The Let's Roll game a party's unfinished link was into, or null when it isn't frozen. (5id2)
export const unfinishedLink = (p) => (p?.relinking && p.lets_roll_game_id) || null

// Finish linking's error: a race (409) just needs another click; others as linkError.
export const finishError = (e, message) =>
  e?.status === 409 ? 'The party changed while linking. Click Finish linking again.' : capitalised(linkError(e, message, 'Finish linking'))

// The stub's players: characters claimed by someone other than the GM viewing.
export const players = (chars) => (chars || []).filter((c) => c.claimed && !c.mine).map((c) => c.name)

// The Create game warning for those players, or '' when there are none.
export function waitingWarning(names) {
  if (!names?.length) return ''
  const who = names.length === 1 ? `${names[0]}’s player` : `The players of ${names.join(', ')}`
  return `${who} won’t see this party until they open the game in Let’s Roll and click Join game.`
}

// The game a Create game answer opened, for onLinked; throws when the answer names none.
export function createdGame(p) {
  if (!p?.lets_roll_game_id) throw new Error('The answer named no Let’s Roll game. Reload to see the party.')
  return { id: p.lets_roll_game_id, name: p.name, am_gm: true }
}

export const capitalised = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s)

// The party list once a stub is linked: the stub goes, the game stays (or is added).
export function afterLink(list, stubID, game) {
  const g = { ...game, id: String(game.id), stub: false }
  const rest = (list || []).filter((x) => x.id !== stubID)
  return rest.some((x) => x.id === g.id) ? rest : [...rest, g]
}

// The adoption proposal's starting map: each character's suggested match, else
// kept as an NPC ('').
export const defaultMap = (proposal) => Object.fromEntries((proposal?.characters || []).map((c) => [c.id, c.suggested || '']))

// Why a map can't be sent, or null: each Let's Roll character takes at most one.
export function mapProblem(map, letsRoll) {
  const seen = new Set()
  for (const to of Object.values(map || {})) {
    if (!to) continue
    if (seen.has(to)) return `${letsRoll?.find((c) => c.id === to)?.name || to} is picked twice`
    seen.add(to)
  }
  return null
}

// What a roster row says about who plays the character.
export function characterStatus(c) {
  if (c.npc) return 'NPC'
  if (c.mine) return 'you'
  return c.claimed ? 'claimed' : 'unclaimed'
}

// The delete confirm's warning for the stub's players (5c66), or '' when there are none.
export function deleteWarning(names) {
  if (!names.length) return ''
  const who = names.length === 1 ? `${names[0]}’s player loses` : `The players of ${names.join(', ')} lose`
  return `${who} this party and what they hold in it until you restore it.`
}

// "erased on 17 January" for a deleted party's purge_at (5c66).
export const erasedOn = (iso, locale) =>
  `erased on ${new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })}`
