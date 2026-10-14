# Reviewer notes (orchestrator only; reviewers don't see this file)

party-treasure-web: player + GM SPA for party-treasure-api, sibling of encounter-builder-web.

**Roster:** api-seam (OAC/bearer/GM-gating seam), treasure-trust (masking + ledger amounts), test-coverage, terraform, plus starters code-reviewer and silent-failure-hunter. The other four defaults are dropped: small JS app with no TypeScript; complexity/comment lenses aren't earning their cost yet.

**CI today:** `npm run build`, `npm test`, `terraform fmt`/`validate`, shellcheck.

Gemini Code Assist is retired from this org; `config.json` disables it.
