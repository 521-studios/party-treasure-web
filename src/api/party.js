// Client for party-treasure-api (/api/party/parties/{gameID}/*). The pool's held
// items + coin ledger. Write endpoints land here slice by slice.
import { request } from './client.js'

export const party = {
  // { id, name, am_gm, lets_roll_game_id?, relinking? }: relinking = a link whose move didn't finish.
  getParty: (gameID, opts) => request('GET', `/api/party/parties/${gameID}`, opts),
  // GET -> { items: Item[], ledger: LedgerEntry[], balances: { POOL: Currency, <playerId>: Currency } }
  // A non-GM viewer's masked+unidentified items arrive with identity stripped
  // (mask_label only) — the API does the masking; the UI just renders what it gets.
  getTreasure: (gameID, opts) => request('GET', `/api/party/parties/${gameID}/treasure`, opts),

  // GM only. Sends just the fields to change (unknown fields 400). Returns the full,
  // unmasked Item. {identified: true} ends masking for players.
  updateItem: (gameID, itemID, body, opts) =>
    request('PATCH', `/api/party/parties/${gameID}/items/${itemID}`, { body, ...opts }),

  // GM only. Marks the item sold and credits coins to its owner, atomically.
  // body = { client_ulid, coins: {gp, sp, cp}, note? }. Reusing a client_ulid is a
  // replay: the API returns the first sale instead of paying twice. Returns
  // { item, ledger }.
  sellItem: (gameID, itemID, body, opts) =>
    request('POST', `/api/party/parties/${gameID}/items/${itemID}/sell`, { body, ...opts }),

  // GM only. A coin move: body = { kind: 'split'|'assign'|'adjust', client_ulid,
  // coins, among|to|owner, note? }. The server builds the allocations (split math
  // included) and returns the LedgerEntry; reusing a client_ulid replays it.
  createLedger: (gameID, body, opts) =>
    request('POST', `/api/party/parties/${gameID}/ledger`, { body, ...opts }),

  // Trades, open to any member. offer body = { from, to, item_ids?, coins, note?,
  // client_ulid }; a reused client_ulid replays the earlier offer. listTrades
  // returns every trade. accept/decline/cancel return the resolved Trade, or 409
  // when it is no longer open (or changed while resolving: reload and retry).
  listTrades: (gameID, opts) => request('GET', `/api/party/parties/${gameID}/trades`, opts),
  offerTrade: (gameID, body, opts) => request('POST', `/api/party/parties/${gameID}/trades`, { body, ...opts }),
  resolveTrade: (gameID, tradeID, action, opts) =>
    request('POST', `/api/party/parties/${gameID}/trades/${tradeID}/${action}`, opts),

  // GM only. Loot handed to the party: body = { client_ulid, items[], coins }, at
  // most 99 items, each { ref, name, qty, masked, mask_label?, identify_dc?,
  // sale_class? }. Every item lands in the pool, held. A reused client_ulid replays
  // the first release (200) instead of adding the loot twice. Returns { items, ledger }.
  createRelease: (gameID, body, opts) =>
    request('POST', `/api/party/parties/${gameID}/releases`, { body, ...opts }),

  // Any member. Returns { game_id, default_sale_percent, sale_proceeds: 'owner'|'pool' }
  // (50 and owner until the GM saves anything).
  getSettings: (gameID, opts) => request('GET', `/api/party/parties/${gameID}/settings`, opts),

  // GM only. Sends just the fields to change; returns the full settings. 409 when
  // another edit landed first (reload and retry).
  updateSettings: (gameID, body, opts) =>
    request('PATCH', `/api/party/parties/${gameID}/settings`, { body, ...opts }),

  // Parties with no Let's Roll game (32oq). listParties returns the caller's
  // [{ id, name, am_gm }]; createParty makes one with the caller as GM (body =
  // { name, client_ulid }; a reused client_ulid returns the first party, 200).
  listParties: (opts) => request('GET', '/api/party/parties', opts),

  // The caller's Let's Roll games, each a party by its id: [{ id, name, am_gm }]. A
  // game's roster: [{ id, owner, name, player?, mine }]. (6gju.15)
  listGames: (opts) => request('GET', '/api/party/games', opts),
  getMembers: (gameID, opts) => request('GET', `/api/party/parties/${gameID}/members`, opts),

  createParty: (body, opts) => request('POST', '/api/party/parties', { body, ...opts }),

  // GM only, a party with no Let's Roll game (5c66). deleteParty hides it from
  // everyone at once (204); for 30 days listDeletedParties returns it as
  // { id, name, am_gm, deleted_at, purge_at } and restoreParty brings it back whole
  // (returns the party; 429 if the GM already runs as many parties as one may).
  deleteParty: (gameID, opts) => request('DELETE', `/api/party/parties/${gameID}`, opts),
  listDeletedParties: (opts) => request('GET', '/api/party/parties?deleted=true', opts),
  restoreParty: (gameID, opts) => request('POST', `/api/party/parties/${gameID}/restore`, opts),

  // A stub's roster: [{ id, owner, name, claimed, mine, npc }]. addCharacter (GM)
  // body = { name, client_ulid, npc? }: the client_ulid becomes the character's id.
  // updateCharacter (GM) sends { name?, npc? }. unclaim: a player leaves their own
  // character, or the GM takes one back.
  getCharacters: (gameID, opts) => request('GET', `/api/party/parties/${gameID}/characters`, opts),
  addCharacter: (gameID, body, opts) => request('POST', `/api/party/parties/${gameID}/characters`, { body, ...opts }),
  updateCharacter: (gameID, charID, body, opts) =>
    request('PATCH', `/api/party/parties/${gameID}/characters/${encodeURIComponent(charID)}`, { body, ...opts }),
  unclaim: (gameID, charID, opts) =>
    request('POST', `/api/party/parties/${gameID}/characters/${encodeURIComponent(charID)}/unclaim`, opts),

  // The GM's invite link. makeInvite returns { token, created_at } and revokes the
  // old one; the token is never shown again (getInvite has only the dates, 404 when
  // there is no link). The token is secret: it goes in bodies, never in a path.
  getInvite: (gameID, opts) => request('GET', `/api/party/parties/${gameID}/invite`, opts),
  makeInvite: (gameID, opts) => request('PUT', `/api/party/parties/${gameID}/invite`, { body: {}, ...opts }),
  revokeInvite: (gameID, opts) => request('DELETE', `/api/party/parties/${gameID}/invite`, opts),

  // For someone Party Treasure is closed to: a player in a Let's Roll game that uses it is
  // let in. → { access: 'yes' | 'no' | 'refused' }; a 503 is not known (04mpl.8).
  askAccess: (opts) => request('POST', '/api/party/access', opts),

  // Joining: lookupInvite → { party, characters } (the unclaimed ones and the
  // caller's own); claimInvite body = { token, character_id } or { token, name,
  // client_ulid } → { party, character }. A bad or revoked token is a 404.
  lookupInvite: (token, opts) => request('POST', '/api/party/invites/lookup', { body: { token }, ...opts }),
  claimInvite: (body, opts) => request('POST', '/api/party/invites/claim', { body, ...opts }),

  // Linking a stub to a Let's Roll game the GM runs (32oq.3), one-way. getAdoption
  // → { game, characters: [{ ...character, suggested? }], lets_roll_characters:
  // [{ id, name, player? }], losing_access: [name] }. adopt body = { game_id, map:
  // { <character id>: <lets-roll character id, or '' to keep as the GM's NPC> } };
  // a 409 for open trades lists them in open_trades. A re-POST finishes an
  // interrupted link.
  getAdoption: (gameID, game, opts) =>
    request('GET', `/api/party/parties/${gameID}/adoption?game_id=${encodeURIComponent(game)}`, opts),
  adopt: (gameID, body, opts) => request('POST', `/api/party/parties/${gameID}/adopt`, { body, ...opts }),
  // Create a Let's Roll game from this stub (32oq.5): one character per character,
  // then linked as adopt links. → the party, with lets_roll_game_id. A re-POST finishes.
  createGame: (gameID, opts) => request('POST', `/api/party/parties/${gameID}/lets-roll-game`, opts),
}
