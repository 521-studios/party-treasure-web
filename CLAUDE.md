# party-treasure-web

Player + GM SPA for party-treasure-api, part of the 521 cluster. Sibling of
`encounter-builder-web` — mirror its patterns when extending.

New here? [`docs/LANE.md`](docs/LANE.md): what this lane owns, releases and the way back, Devon's
decisions, traps, and what to check before a merge.

## Layout
```
party-treasure-web/
├── src/
│   ├── api/            # client.js (/api/party/*, X-Access-Token + OAC body hash),
│   │                   #   pfsrd2.js (/api/pfsrd2 item lookups), party.js (treasure, games, rosters),
│   │                   #   token.js, errors.js
│   ├── auth/oidc.js    # auth-service Authorization-Code + PKCE (access_token is the bearer)
│   ├── components/     # CampaignList (+ StartParty), TreasureView, ItemDetail, MoveCoins, Trades,
│   │                   #   AddTreasure (GM intake, POST /releases), PartyRules (inline settings),
│   │                   #   Roster (stub roster + invite link), JoinParty (invite landing),
│   │                   #   LinkGame (GM links a stub to a Let's Roll game)
│   ├── treasure.js     # pure helpers (labels, owners/grouping, balances, refSource) — tested
│   ├── parties.js      # stub-party helpers (merge lists, invite fragment, roster shape) — tested
│   └── App.jsx         # (closed page) → signin → (join) → party select → TreasureView
├── terraform/          # SPA S3 bucket (app layer; infra-frontend owns the edge)
├── scripts/            # upload-site.sh, invalidate.sh
└── .github/workflows/  # ci.yml (build+test+tf+shellcheck), deploy.yml (guarded CD)
```

## Auth / API seam
Every party-treasure call goes through `src/api/client.js`: bearer in
`X-Access-Token` (OAC overwrites `Authorization`), and bodied requests set
`x-amz-content-sha256` (OAC does not hash the body → Function URL 403s without it).
The SPA never calls lets-roll itself (6gju.15): its games and rosters come from
party-treasure-api. GM vs player comes from the
party's `am_gm`.

Closed to strangers (04mpl.8, 521-architect admin-app.md §3): `src/access.js` decides what someone
sees before anything else shows, with 521-auth's package (`@521studios/access`, pinned by commit):
the `apps` list in their token, one forced renewal, then `POST /access` for players of a Let's Roll
game that uses Party Treasure. Not known is never shown as closed. An invite link's page comes
first. A page already open is never replaced: a refused change shows a notice above it. The app menu
shows only what `seen.can` allows. Undoing it: party-treasure-api goes back first.

Report a problem (tpp4w.5.1): the button is report-service's package, pinned by commit; its calls
go through `src/api/reports.js`. Mark anything that shows an email `data-report-hide`. On only where
`VITE_REPORTS=1`.

## Parties (32oq)
The list merges `GET /api/party/games` (the caller's lets-roll games) with `GET /parties` (stubs:
parties with no Let's Roll game); either failing still lists the other. A stub's roster
is `GET /parties/{id}/characters`, a linked party's `/members`, both with a `mine` flag
for the viewer's own; `TreasureView.loadRoster` picks. Invite links are
`/#join=<token>`: the token stays in the fragment (never sent to a server), is moved to
sessionStorage (`pt.join`) to survive sign-in, and goes to the API only in bodies.

Linking (32oq.3, one-way): a stub's GM picks one of their lets-roll games in `LinkGame`
(`GET /adoption` proposes, `POST /adopt` links), then the app opens the game. An
adopted game's roster is lets-roll's plus the party's own `/characters` (`adoptedRows`:
NPCs as owners, linked characters as history names only); other games answer 409 there.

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
- `npm run build` + `npm test` clean; `tofu fmt`/`validate` clean; shellcheck clean.
- All work via PR; staging deploys on merge to `main`, production is manual dispatch.
- Keep pure logic (labels, currency, split math) in testable modules; keep
  components thin.
- IaC CLI is `tofu` (OpenTofu, same as CI); `terraform` isn't installed on ares. Run `tofu fmt`/`validate`/`plan` in `terraform/`.
