// Pure display helpers for the treasure view. Kept out of the component so the
// label/mask and currency logic is unit-tested without a DOM.

const DENOMS = ['pp', 'gp', 'sp', 'cp'] // high → low, PF2e order

// How an item's name shows in the list. A masked item whose identity the API has
// NOT revealed arrives with name === '' (identity stripped for non-GM viewers);
// fall back to its mask_label ("a glowing rod"). isMasked drives the italic style.
export function itemLabel(item) {
  const name = (item.name || '').trim()
  if (name) return { text: name, isMasked: false }
  const label = (item.mask_label || '').trim()
  if (label) return { text: label, isMasked: true }
  return { text: 'Unknown item', isMasked: true }
}

// Currency object → "1 pp 12 gp 5 sp" (omit zero denominations). Empty → "—".
export function formatCurrency(coins) {
  if (!coins) return '—'
  const parts = DENOMS.filter((d) => coins[d]).map((d) => `${coins[d]} ${d}`)
  return parts.length ? parts.join(' ') : '—'
}
