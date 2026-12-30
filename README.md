# party-treasure-web

Player + GM SPA for **party-treasure-api** — the party's shared loot pool: held
items, coin ledger, identify/trade/split/sell flows. Sibling of
`encounter-builder-web`; same stack and cluster conventions.

## Stack

Vite + React 18, `oidc-client-ts` (lets-roll Authorization-Code + PKCE),
`@521studios/pfsrd2-display` for item rendering. Served as static assets from an
S3 bucket behind the shared CloudFront edge (`party-treasure-cf`, infra-frontend
bead 848p), which routes `/api/party/*` → party-treasure-api and
`/api/pfsrd2/*` → pfsrd2-data-api.

## Dev

```bash
npm install
npm run dev      # :5174, proxies /api to the staging edge (see vite.config.js)
npm test         # node --test: *.test.js, and *.test.jsx rendered to markup (no DOM)
npm run build
```

`npm run dev` authenticates against staging lets-roll and proxies `/api` to
`party-treasure.staging.521studios.com`. That edge is stood up by bead 848p; until
it lands, dev has no backend to proxy to.

## Auth / API

Bearer rides in `X-Access-Token` (CloudFront OAC overwrites `Authorization` with
its SigV4 signature). Bodied requests must carry `x-amz-content-sha256` (OAC does
not hash the body). The SPA doesn't call lets-roll: its games and rosters come from
party-treasure-api. See `src/api/client.js`.

## Status

Read-only: auth → campaign list → treasure view. Balances for the pool and every
character, then My items / Party pool / Held by others; clicking a name opens the
item's ItemCard (masked items show their label only). Later slices: identify, trades, split
calculator, mark-for-sale/sell, GM release intake + manual entry + settings.

## Layers

This repo owns the SPA S3 bucket (`terraform/`). infra-frontend's
`party-treasure-cf` owns the distribution/DNS and reads this bucket from remote
state. Deploy: staging auto on merge to `main`; production is manual dispatch.
