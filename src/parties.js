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
  return [
    ...(games || []).map((g) => ({ ...g, id: String(g.id), stub: false })),
    ...(stubs || []).filter((p) => !p.lets_roll_game_id).map((p) => ({ ...p, id: String(p.id), stub: true })),
  ]
}

// A stub's /characters → the roster shape treasure.js uses ({ owner, name, ... }),
// carrying the API's mine/npc/claimed so isMine needs no principal ids.
export function stubCharacters(list) {
  return (list || []).map((c) => ({ id: c.id, owner: c.owner || `CHARACTER#${c.id}`, name: c.name, mine: !!c.mine, npc: !!c.npc, claimed: !!c.claimed }))
}

// What a roster row says about who plays the character.
export function characterStatus(c) {
  if (c.npc) return 'NPC'
  if (c.mine) return 'you'
  return c.claimed ? 'claimed' : 'unclaimed'
}
