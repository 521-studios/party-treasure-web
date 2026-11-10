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

  // --- later slices (do not call yet) ---
  // createRelease: (gameID, body, opts) => request('POST', `/api/party/parties/${gameID}/releases`, { body, ...opts }),
  // createLedger:  (gameID, body, opts) => request('POST', `/api/party/parties/${gameID}/ledger`, { body, ...opts }),
  // trades:        offer/accept/decline/cancel under `/api/party/parties/${gameID}/trades`
}
