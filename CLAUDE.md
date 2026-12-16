# party-treasure-web

Player + GM SPA for party-treasure-api, part of the 521 cluster. Sibling of
`encounter-builder-web` — mirror its patterns when extending.

## Layout
```
party-treasure-web/
├── src/
│   ├── api/            # client.js (/api/party/*, X-Access-Token + OAC body hash),
│   │                   #   letsroll.js (/api/v1, cross-origin bearer), pfsrd2.js
│   │                   #   (/api/pfsrd2 item lookups), party.js (treasure endpoints),
│   │                   #   token.js, errors.js
│   ├── auth/oidc.js    # lets-roll Authorization-Code + PKCE (access_token is the bearer)
│   ├── components/     # CampaignList, TreasureView, ItemDetail, MoveCoins, Trades,
│   │                   #   AddTreasure (GM intake, POST /releases), PartyRules (inline settings)
│   ├── treasure.js     # pure helpers (labels, owners/grouping, balances, refSource) — tested
│   └── App.jsx         # loading → signin → campaign select → TreasureView
├── terraform/          # SPA S3 bucket (app layer; infra-frontend owns the edge)
├── scripts/            # upload-site.sh, invalidate.sh
└── .github/workflows/  # ci.yml (build+test+tf+shellcheck), deploy.yml (guarded CD)
```

## Auth / API seam
Every party-treasure call goes through `src/api/client.js`: bearer in
`X-Access-Token` (OAC overwrites `Authorization`), and bodied requests set
`x-amz-content-sha256` (OAC does not hash the body → Function URL 403s without it).
lets-roll is cross-origin (`Authorization: Bearer`). GM vs player comes from the
lets-roll game's `am_gm`.

## Masking (do not reimplement)
party-treasure-api strips a masked+unidentified item's identity server-side for
non-GM viewers (`MaskItemFor`: ref blanked, name replaced by the mask label). The
SPA renders what it receives; `refSource()` also fails closed so a player's hidden
item is never fetched, and `ItemDetail` shows the library's masked `ItemCard`.
Never hold or infer the real identity client-side for unidentified items.

## Dev
```bash
npm install && npm run dev   # :5174, /api proxied to the staging edge
npm test                     # capped: flock, 2 workers, 2 GB heap; `npm test -- <file>` for one file
.reviewers/bin/mutant.sh <src> <sed-expr> <test>...  # one mutant: scratch copy, 2G scope, 120 s; OOM/timeout = killed
```

## Conventions
- `npm run build` + `npm test` clean; `terraform fmt`/`validate` clean; shellcheck clean.
- All work via PR; staging deploys on merge to `main`, production is manual dispatch.
- Keep pure logic (labels, currency, split math) in testable modules; keep
  components thin.
- On ares only `tofu` is installed (no `terraform`): use it for local `fmt`/`validate` in `terraform/`. CI and deploy run Terraform 1.9 against the S3 state, so never `plan`/`apply` it locally.
