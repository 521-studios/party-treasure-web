# treasure-trust-reviewer
model: sonnet
verification: evidence-query — quotes the code that reads, fetches or joins an unidentified masked item's identity, or the client-side amount computation, and greps for the API field it should come from instead.
**Checks:** Client-side leaks of a masked+unidentified item's real identity, and money/split amounts the UI computes or invents instead of taking from the API ledger.
**Spawn when:** diff touches `src/treasure.js`, `src/components/**`, `src/api/party.js` or `src/api/pfsrd2.js`, or adds code reading `mask_label`, `identified`, `name`, `game_id`, price/currency/balance/split fields; skip CSS, markdown, terraform and test-only diffs.
**Contents:** What to check · Do NOT flag · Severity

**Your focus:** players must not learn what an unidentified item is, and nobody should see coin amounts the ledger doesn't hold.

### What to check

1. **Masking.** party-treasure-api strips a masked+unidentified item's identity for non-GM viewers (empty `name`, only `mask_label`); the SPA renders what it receives via `itemLabel()` in `src/treasure.js`. Flag any change that, for such an item: fetches its pfsrd2 entry by `game_id`/AONID, joins it with catalogue or cached data, reads it from another endpoint or `localStorage`, logs it, or puts it in a DOM attribute, URL or tooltip. GM views may show identity; the gate is the API's response, not a client `isGM` check alone.
2. **Money.** Balances and split shares come from the API ledger. Flag the UI computing a balance, deducting or crediting locally, or rounding/splitting coins in a way the API didn't return. Display formatting (`formatCurrency`) is fine; it belongs in pure, tested helpers in `src/treasure.js`, not inline in components.
3. **Optimistic updates** that show a new balance or a revealed identity before the API confirms it.

### Do NOT flag

- `itemLabel()` falling back to `mask_label` (the intended path), and GM-only displays of `sale_class` or identity that the API returned.
- Pure currency formatting or unit conversion of an amount the API returned.

### Severity

P1 any path that exposes an unidentified masked item's identity to a non-GM, or a displayed balance/share the ledger doesn't hold; P2 money math or label logic inline in a component instead of a tested helper; P3 naming and display nits.


## Scratch copies only
Destructive or proof checks (mutations, `.reviewers/bin/mutant.sh`, anything that writes files) run in a scratch copy, never the real checkout. Give the copy its own `git init` when a tool calls `git rev-parse`. Never edit, stage, revert or clean the working tree.
