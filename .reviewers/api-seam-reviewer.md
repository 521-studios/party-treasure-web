# api-seam-reviewer
model: sonnet
verification: evidence-query — quotes the call site and greps `src/api/` for the `request()`/`buildHeaders` path it bypasses or the header it sets; GM-gating findings quote the UI control and the endpoint it calls.
**Checks:** API calls that bypass `src/api/client.js`, wrong bearer header per origin, missing `x-amz-content-sha256` on bodied requests, UI exposing writes a non-GM would get 403 for.
**Spawn when:** diff adds or changes a `fetch`/`fetchImpl` call, a file under `src/api/`, an `Authorization`/`X-Access-Token`/`x-amz-content-sha256` header, or an `isGM`/`am_gm` condition; skip CSS, markdown, terraform and test-only diffs.
**Contents:** What to check · Do NOT flag · Severity

**Your focus:** every request to `/api/party/*` and `/api/pfsrd2/*` crosses CloudFront OAC to a Lambda Function URL, which has two hard rules; lets-roll is the one cross-origin exception.

### What to check

1. **One seam.** party-treasure and pfsrd2 calls go through `request()` in `src/api/client.js` (or a module built on it, like `src/api/party.js`). Flag a raw `fetch`/`fetchImpl` to `config.apiBase` or `/api/party`/`/api/pfsrd2` outside it.
2. **Bearer header by origin.** party-treasure and pfsrd2: `X-Access-Token`, never `Authorization` (OAC overwrites `Authorization` with its SigV4 signature). lets-roll (`config.letsRollURL`, `src/api/letsroll.js`): `Authorization: Bearer`. Flag either one swapped.
3. **Body hash.** Any request with a body to the party-treasure/pfsrd2 origin must send `x-amz-content-sha256` = hex SHA-256 of the exact body string sent. Flag a body that is re-serialised after hashing, or a new bodied path that skips `request()`.
4. **GM gating.** Role comes from the lets-roll game's `am_gm` (passed down as `isGM`). The server is authoritative, so the UI must not offer a write (button, form, action) to a non-GM that the API would 403; and must not hide a player-allowed action behind `isGM`. Quote the control and the endpoint.

### Do NOT flag

- `fetchImpl`/`tokenProvider` injection parameters (test seams).
- `src/api/letsroll.js` and `src/auth/oidc.js` using `Authorization: Bearer` or their own `fetch` to lets-roll (`config.letsRollURL`) or the issuer (`config.authority`).
- GET requests without a body hash.

### Severity

P1 a party/pfsrd2 request with `Authorization` instead of `X-Access-Token`, or a bodied request without a correct hash (403 in production); P2 a raw fetch that happens to set both headers correctly, or a UI write exposed to non-GMs; P3 a player action hidden behind `isGM`.


## Scratch copies only
Destructive or proof checks (mutations, `.reviewers/bin/mutant.sh`, anything that writes files) run in a scratch copy, never the real checkout. Give the copy its own `git init` when a tool calls `git rev-parse`. Never edit, stage, revert or clean the working tree.
