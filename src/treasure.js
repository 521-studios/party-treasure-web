// Pure display helpers for the treasure view. Kept out of the component so the
// label/mask, ownership and currency logic is unit-tested without a DOM.

const DENOMS = ['pp', 'gp', 'sp', 'cp'] // high → low, PF2e order

export const POOL = 'POOL' // party-treasure-api's owner sentinel for unassigned loot

// The real identity is hidden from this viewer. party-treasure-api blanks the ref
// and swaps the name for the mask label for non-GM viewers; a GM still gets the
// real item but should see that players don't.
export function isHidden(item) {
  return !!item.masked && !item.identified
}

// How an item's name shows in the list. isMasked drives the italic style.
export function itemLabel(item) {
  const name = (item.name || '').trim()
  const text = name || (item.mask_label || '').trim() || 'Unknown item'
  return { text, isMasked: isHidden(item) || !name }
}

// The treasure state with one item swapped for its updated copy. data is null when
// the view moved to another campaign while the update was in flight.
export function replaceItem(data, updated) {
  if (!data) return data
  return { ...data, items: data.items.map((it) => (it.id === updated.id ? updated : it)) }
}

// Currency object → "1 pp 12 gp 5 sp" (omit zero denominations). Empty → "—".
export function formatCurrency(coins) {
  if (!coins) return '—'
  const parts = DENOMS.filter((d) => coins[d]).map((d) => `${coins[d]} ${d}`)
  return parts.length ? parts.join(' ') : '—'
}

// lets-roll roster → { owner: "CHARACTER#<id>", name, userId }. Rows without a
// character_id can't own anything, so they're dropped (no "CHARACTER#null").
export function characters(members) {
  return (members || []).filter((m) => m.character_id != null).map((m) => ({
    owner: `CHARACTER#${m.character_id}`,
    name: m.character_name || m.username || `Character ${m.character_id}`,
    userId: m.user_id == null ? null : String(m.user_id),
  }))
}

// Owner key → display name. Unknown characters (left the game) keep their key.
export function ownerName(owner, chars) {
  if (owner === POOL) return 'Party pool'
  return chars.find((c) => c.owner === owner)?.name || owner
}

// Split held items into the viewer's, the pool's, and other characters'. `sub` is
// the OIDC subject (the lets-roll user id). Sold items are gone; they're dropped.
export function groupItems(items, chars, sub) {
  const me = sub == null ? null : String(sub) // never let a missing id match another missing id
  const mine = new Set(chars.filter((c) => me !== null && c.userId === me).map((c) => c.owner))
  const groups = { mine: [], pool: [], others: [] }
  for (const it of items || []) {
    if (it.status === 'sold') continue
    const owner = it.owner || POOL
    if (owner === POOL) groups.pool.push(it)
    else if (mine.has(owner)) groups.mine.push(it)
    else groups.others.push(it)
  }
  return groups
}

// Balance rows, always shown: the pool first, then every character (zero if no
// ledger entry yet), then any owner the ledger knows that the roster doesn't.
export function balanceRows(balances, chars) {
  const b = balances || {}
  const rows = [{ owner: POOL, name: 'Party pool', coins: b[POOL] }]
  for (const c of chars) rows.push({ owner: c.owner, name: c.name, coins: b[c.owner] })
  for (const owner of Object.keys(b)) {
    if (!rows.some((r) => r.owner === owner)) rows.push({ owner, name: owner, coins: b[owner] })
  }
  return rows
}

// What the detail view can render for an item's ref (the shared ContentRef shape):
//   hidden  → nothing; identity withheld (ref blanked for non-GM viewers)
//   fetch   → pristine catalog item; GET the full entry by game_id
//   json    → derived item; ref.json is the resolved stat block
//   custom  → freeform loot ({ name, value_cp }); no stat block to show
//   none    → nothing to show (empty or unrecognised ref on a visible item)
// Fails closed: a hidden item for a non-GM is never resolved, even if a ref came back.
export function refSource(item, isGM) {
  if (!isGM && isHidden(item)) return { kind: 'hidden' }
  const ref = item.ref || {}
  if (ref.game_id) return { kind: 'fetch', gameId: ref.game_id }
  if (ref.json && ref.base) return { kind: 'json', data: ref.json }
  if (ref.json) return { kind: 'custom', data: ref.json }
  return { kind: 'none' }
}

// Copper → gp/sp/cp for display (custom loot stores value_cp). No pp: prices read
// in gp, like the books.
export function cpToCoins(cp) {
  return { gp: Math.floor(cp / 100), sp: Math.floor((cp % 100) / 10), cp: cp % 10 }
}

// The prefilled sale price for the whole stack, in copper: unit price × qty ×
// sale_percent (the API already pins pure treasure at 100). The unit price is the
// ref's composed price_cp, freeform loot's value_cp, or entryCp (the pfsrd2 entry's
// price, which the caller resolves). null when nothing has a fixed price, so the GM
// types the amount.
export function saleOfferCp(item, entryCp) {
  const ref = item.ref || {}
  const unit = ref.price_cp ?? (ref.base ? null : ref.json?.value_cp) ?? entryCp
  if (unit == null) return null
  return Math.floor((unit * (item.qty || 1) * (item.sale_percent ?? 100)) / 100)
}

// A sell-form coin field → a non-negative whole number, or null if it isn't one.
// Blank counts as 0.
export function coinField(text) {
  const s = String(text ?? '').trim()
  if (s === '') return 0
  return /^\d+$/.test(s) ? Number(s) : null
}

// A signed whole number (adjust is a correction, so it may be negative), or null.
// Blank counts as 0.
export function signedField(text) {
  const s = String(text ?? '').trim()
  if (s === '') return 0
  return /^-?\d+$/.test(s) ? Number(s) : null
}

export const MOVE_DENOMS = ['pp', 'gp', 'sp', 'cp']

// The POST /ledger body for a GM coin move, or { error }. Only shapes and checks
// the request; the server owns the split math (model.EvenSplit) and builds the
// allocations, so nothing here predicts who gets what.
export function moveBody({ kind, coins, to, among, owner, note }, clientUlid) {
  const parse = kind === 'adjust' ? signedField : coinField
  const c = {}
  for (const d of MOVE_DENOMS) {
    const v = parse(coins[d])
    if (v === null) {
      return { error: kind === 'adjust' ? 'Coin amounts must be whole numbers.' : 'Coin amounts must be whole numbers, 0 or more.' }
    }
    if (v) c[d] = v
  }
  if (!Object.keys(c).length) return { error: 'Enter an amount.' }
  const body = { kind, client_ulid: clientUlid, coins: c }
  if (kind === 'split') {
    if (!among?.length) return { error: 'Pick at least one character.' }
    body.among = among
  } else if (kind === 'assign') {
    if (!to) return { error: 'Pick a character.' }
    body.to = to
  } else if (kind === 'adjust') {
    if (!owner) return { error: 'Pick whose balance to correct.' }
    body.owner = owner
  } else {
    return { error: `Unknown move ${kind}.` }
  }
  if (note?.trim()) body.note = note.trim()
  return { body }
}

// The server's allocations for a move, named for display. Empty when the move
// moved nothing (a split too small to give anyone a whole coin).
export function allocationRows(entry, chars) {
  return (entry?.allocations || []).map((a) => ({ owner: a.owner, name: ownerName(a.owner, chars), coins: a.coins }))
}

// A ledger write answered with a different move than the one just sent: the
// client_ulid replayed an earlier attempt that had landed (its response lost),
// and the GM's edits since were not applied. Compares kind, coins, note and the
// recipients the server allocated to (the pool's debit row aside). A split that
// moved nothing has no allocations, so its recipients can't be compared.
export function isStaleReplay(body, entry) {
  if (!entry || entry.kind !== body.kind) return true
  if (MOVE_DENOMS.some((d) => (body.coins[d] || 0) !== (entry.coins?.[d] || 0))) return true
  if ((body.note || '') !== (entry.note || '')) return true
  const allocs = entry.allocations || []
  if (!allocs.length) return false
  const owners = (list) => [...new Set(list)].sort().join('|')
  const got = allocs.map((a) => a.owner).filter((o) => body.kind === 'adjust' || o !== POOL)
  const want = body.kind === 'split' ? body.among : [body.kind === 'assign' ? body.to : body.owner]
  return owners(got) !== owners(want)
}
