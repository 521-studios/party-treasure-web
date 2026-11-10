// Client for party-treasure-api (/api/party/parties/{gameID}/*). The pool's held
// items + coin ledger. Write endpoints land here slice by slice.
import { request } from './client.js'

export const party = {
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

  // --- later slices (do not call yet) ---
  // createRelease: (gameID, body, opts) => request('POST', `/api/party/parties/${gameID}/releases`, { body, ...opts }),
  // trades:        offer/accept/decline/cancel under `/api/party/parties/${gameID}/trades`
}
