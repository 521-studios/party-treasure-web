// Client for party-treasure-api (/api/party/parties/{gameID}/*). The pool's held
// items + coin ledger. Only getTreasure is implemented in this foundation slice;
// the write endpoints (release intake, item lifecycle, ledger moves, trades) are
// stubbed as a map of the surface so later slices have one place to fill in.
import { request } from './client.js'

export const party = {
  // GET -> { items: Item[], ledger: LedgerEntry[], balances: { POOL: Currency, <playerId>: Currency } }
  // A non-GM viewer's masked+unidentified items arrive with identity stripped
  // (mask_label only) — the API does the masking; the UI just renders what it gets.
  getTreasure: (gameID, opts) => request('GET', `/api/party/parties/${gameID}/treasure`, opts),

  // --- later slices (do not call yet) ---
  // createRelease: (gameID, body, opts) => request('POST', `/api/party/parties/${gameID}/releases`, { body, ...opts }),
  // updateItem:    (gameID, itemID, body, opts) => request('PATCH', `/api/party/parties/${gameID}/items/${itemID}`, { body, ...opts }),
  // createLedger:  (gameID, body, opts) => request('POST', `/api/party/parties/${gameID}/ledger`, { body, ...opts }),
  // trades:        offer/accept/decline/cancel under `/api/party/parties/${gameID}/trades`
}
