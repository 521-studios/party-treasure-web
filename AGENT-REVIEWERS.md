# Agent reviewers — party-treasure-web

Focused review checklist for PRs in this repo. Mirror `encounter-builder-web`.

## Correctness
- API calls go through `src/api/client.js`; bodied requests set
  `x-amz-content-sha256` (the client does this — don't bypass `request()` with a
  raw `fetch` that omits it, or the Function URL 403s behind OAC).
- Bearer is `X-Access-Token`, never `Authorization`, for party-treasure/pfsrd2
  (OAC overwrites `Authorization`). lets-roll is the one cross-origin
  `Authorization: Bearer` caller.
- GM vs player gating is driven by the lets-roll game's `am_gm`, and the server is
  the source of truth — the UI must not expose a write the API would 403.

## Security / masking
- NEVER render or derive a masked+unidentified item's real identity client-side.
  The API strips it for non-GM viewers; the UI shows `mask_label` only. A change
  that fetches/joins the real item json for an unidentified masked item is a leak.
- Money/split math is trust-sensitive: keep it in pure, tested helpers; the API
  is authoritative for balances — the UI must not invent amounts the ledger lacks.

## Quality
- Pure logic (labels, currency, split shares) lives in tested modules
  (`src/*.js` + `*.test.js`); components stay thin and render-only.
- No new dependency for what a few lines do; no dead scaffolding ahead of need.
- `npm run build` + `npm test` + `terraform fmt`/`validate` + shellcheck pass.
