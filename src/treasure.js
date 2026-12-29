// Pure display helpers for the treasure view. Kept out of the component so the
// label/mask, ownership and currency logic is unit-tested without a DOM.

import { entryKey, packSize } from '@521studios/pfsrd2-display'

const DENOMS = ['pp', 'gp', 'sp', 'cp'] // high → low, PF2e order

export const POOL = 'POOL' // party-treasure-api's owner sentinel for unassigned loot

// The real identity is hidden from this viewer. party-treasure-api blanks the ref
// and swaps the name for the mask label for non-GM viewers; a GM still gets the
// real item but should see that players don't.
export function isHidden(item) {
  return !!item.masked && !item.identified
}

// How an item's name shows in the list. isMasked drives the italic style.
// Whether an item's row matches the list filter: its shown label, any case. (0v69)
export function matchesQuery(item, query) {
  return itemLabel(item).text.toLowerCase().includes(query.trim().toLowerCase())
}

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

// A balance cell. Moves never make change, so a stored balance can mix signs
// (18 gp, −10 sp); show it as its copper value in gp/sp/cp (17 gp). Same-sign
// balances show as stored. Balances only: ledger rows show what was recorded.
const CP_PER = { pp: 1000, gp: 100, sp: 10, cp: 1 }

// A balance cell under the party's coin rule. Exact change shows the coins as
// stored, since that's what can pay; otherwise (fungible, or not loaded yet) by value.
// A polled form field's next text: the server's value, unless the user has edited
// the field away from what it last showed (shown null: nothing shown yet).
export const polledField = (text, shown, next) => (shown === null || text === shown ? next : text)

export const balanceText = (coins, coinRule) => (coinRule === 'exact' ? formatCurrency(coins) : formatBalance(coins))
export function formatBalance(coins) {
  const vals = DENOMS.map((d) => coins?.[d] || 0)
  if (!vals.some((v) => v > 0) || !vals.some((v) => v < 0)) return formatCurrency(coins)
  const total = DENOMS.reduce((sum, d, i) => sum + vals[i] * CP_PER[d], 0)
  const sign = Math.sign(total)
  return formatCurrency(Object.fromEntries(Object.entries(cpToCoins(Math.abs(total))).map(([d, n]) => [d, sign * n])))
}

// lets-roll roster → { owner: "CHARACTER#<id>", name, userId, principalId }. Rows without a
// character_id can't own anything, so they're dropped (no "CHARACTER#null").
export function characters(members) {
  return (members || []).filter((m) => m.character_id != null).map((m) => ({
    owner: `CHARACTER#${m.character_id}`,
    name: m.character_name || m.username || `Character ${m.character_id}`,
    userId: m.user_id ? String(m.user_id) : null, // 0/null = unowned, as the API's Member.Is
    principalId: m.principal_id || null,
  }))
}

// Is this character the signed-in user's? The OIDC sub is the auth-service
// principal (principal_id: a ULID for sign-ups, the user id as text for migrated
// users) or, from Doorkeeper, the lets-roll user id. Same rule as the API's
// letsroll.Member.Is (it enforces; this only shapes the UI). A missing sub never matches.
// A stub party's roster says so itself (mine, from party-treasure-api).
const isMine = (c, sub) => c.mine === true || (sub != null && sub !== '' && (c.principalId === String(sub) || c.userId === String(sub)))

// Owner key → display name. Unknown characters (left the game) keep their key.
export function ownerName(owner, chars) {
  if (owner === POOL) return 'Party pool'
  return chars.find((c) => c.owner === owner)?.name || owner
}

// Who a GM can hand an item to: the pool, then every character. An owner the
// roster doesn't list (e.g. the roster failed to load) stays selectable as-is.
export function ownerOptions(chars, current) {
  const opts = [{ owner: POOL, name: 'Party pool' }, ...(chars || []).map((c) => ({ owner: c.owner, name: c.name }))]
  if (current && !opts.some((o) => o.owner === current)) opts.push({ owner: current, name: current })
  return opts
}

// Split held items into the viewer's, the pool's, and other characters'. `sub` is
// the OIDC subject (see isMine). Sold items are dropped unless showSold,
// then they stay with the owner who sold them. mineShowsOwner: My items names each
// row's owner only when the viewer has more than one character (else it's just them).
export function groupItems(items, chars, sub, showSold = false) {
  const mine = new Set(chars.filter((c) => isMine(c, sub)).map((c) => c.owner))
  const groups = { mine: [], pool: [], others: [], mineShowsOwner: mine.size > 1 }
  for (const it of items || []) {
    if (it.status === 'sold' && !showSold) continue
    const owner = it.owner || POOL
    if (owner === POOL) groups.pool.push(it)
    else if (mine.has(owner)) groups.mine.push(it)
    else groups.others.push(it)
  }
  return groups
}

// Lots that look the same to this viewer (every field but id, qty and history)
// as one stack, first-seen order: [{ key, lots, qty }]. A GM's masked item never
// stacks with an unmasked one, since masked/identified/mask_label are in the key. (93b2)
// Refs match by sameIds, not as JSON: an older copy of one may have no entry ids. (quck.5.5)
export function stackItems(items) {
  const stacks = []
  for (const it of items || []) {
    const { id, qty, history, ...same } = it // eslint-disable-line no-unused-vars
    const ids = {}
    if (same.ref) same.ref = takeIds(same.ref, ids)
    const look = JSON.stringify(Object.keys(same).sort().map((k) => [k, same[k]]))
    let st = stacks.find((s) => s.look === look && sameIds(s.ids, ids))
    // The key stays the first lot's: the offer form keeps typed counts under it.
    if (!st) stacks.push((st = { key: look + JSON.stringify(ids), look, ids, lots: [], qty: 0 }))
    for (const at in ids) st.ids[at] = { ...ids[at], ...st.ids[at] } // an older lot's stack learns the entry id
    st.lots.push(it)
    st.qty += it.qty || 1
  }
  return stacks.map(({ key, lots, qty }) => ({ key, lots, qty }))
}

// A copy of a ref without its pfsrd2 ids, which go into ids by place:
// { '/base': { entry, game }, '/modifications/0/effect_': … }. json is left as it is.
function takeIds(v, ids, at = '') {
  if (Array.isArray(v)) return v.map((x, i) => takeIds(x, ids, `${at}/${i}`))
  if (!v || typeof v !== 'object') return v
  const rest = {}
  for (const [k, x] of Object.entries(v)) {
    const m = /^(|.*_)(entry|game)_id$/.exec(k)
    if (m) (ids[`${at}/${m[1]}`] ||= {})[m[2]] = x
    else rest[k] = k === 'json' ? x : takeIds(x, ids, `${at}/${k}`)
  }
  return rest
}

// The same entry at every place: by entry id or, where either side has none, by game_id.
function sameIds(a, b) {
  return Object.keys({ ...a, ...b }).every((at) => {
    const x = a[at] || {}
    const y = b[at] || {}
    if (x.entry && y.entry) return x.entry === y.entry
    return x.game === y.game && !!(x.game || (!x.entry && !y.entry)) // one id against none is no match
  })
}

// Balance rows, always shown: the pool first, then every character (zero if no
// ledger entry yet), then any owner the ledger knows that the roster doesn't.
export function balanceRows(balances, chars) {
  const b = balances || {}
  const rows = [{ owner: POOL, name: 'Party pool', coins: b[POOL] }]
  for (const c of chars) rows.push({ owner: c.owner, name: c.name, coins: b[c.owner] })
  // A ledger-only owner shows only while it holds coins: after a link moves a
  // character's coins on, its old key nets to zero. One still holding coins has no
  // roster name, so it reads as a former character, not its raw key. (vhez)
  for (const owner of Object.keys(b)) {
    const held = Object.values(b[owner] || {}).some((n) => n)
    if (held && !rows.some((r) => r.owner === owner)) rows.push({ owner, name: 'Former character', coins: b[owner] })
  }
  return rows
}

// What the detail view can render for an item's ref (the shared ContentRef shape):
//   hidden  → nothing; identity withheld (ref blanked for non-GM viewers)
//   fetch   → pristine catalog item; GET the full entry by id (its entry id, else its game_id)
//   json    → derived item; ref.json is the resolved stat block
//   custom  → freeform loot ({ name, value_cp }); no stat block to show
//   none    → nothing to show (empty or unrecognised ref on a visible item)
// Fails closed: a hidden item for a non-GM is never resolved, even if a ref came back.
export function refSource(item, isGM) {
  if (!isGM && isHidden(item)) return { kind: 'hidden' }
  const ref = item.ref || {}
  const id = entryKey(ref)
  if (id) return { kind: 'fetch', id }
  if (ref.json && ref.base) return { kind: 'json', data: ref.json }
  if (ref.json) return { kind: 'custom', data: ref.json }
  return { kind: 'none' }
}

// A row's level and price, as the books list them (5ygj): the released variant's,
// else the base entry's. entries maps refSource id → fetched pfsrd2 entry; a composed
// price_cp or custom value_cp wins over the catalog price, and the item's own realized
// value_cp over both. Nothing for a hidden item.
// each: the row shows a ×N count, so the unit price says so ("2 sp each"). A list price
// that buys a pack always says that instead ("1 sp for 10" arrows): qty is single pieces.
export function rowFacts(item, isGM, entries, each = false) {
  const src = refSource(item, isGM)
  if (src.kind === 'hidden') return []
  const data = src.kind === 'fetch' ? entries?.[src.id] : src.kind === 'json' ? src.data : null
  const sb = data?.stat_block || data || {}
  const v = (Array.isArray(sb.variants) ? sb.variants : []).find((x) => x?.name === item.variant)
  const facts = v || sb // a released variant's own level and price, never mixed with the base's
  const cp = item.ref?.price_cp ?? (src.kind === 'custom' ? src.data.value_cp : null)
  const level = facts.level
  const own = worthText(item) ?? (cp ? formatCurrency(cpToCoins(cp)) : null)
  const listed = own == null && cp == null ? facts.price?.text : null
  const pack = listed ? packSize(facts) : 1
  const price = own ?? listed
  const per = pack > 1 ? ` for ${pack}` : each ? ' each' : ''
  return [level != null ? `Lvl ${level}` : null, price ? price + per : null].filter(Boolean)
}

// One unit's realized value, fixed at release by a skill check (5nf0), as text, or
// null when the item has its normal price. 0 is a real value, unlike an unset price.
export function worthText(item) {
  if (item.value_cp == null) return null
  return item.value_cp ? formatCurrency(cpToCoins(item.value_cp)) : '0 gp'
}

// Copper → gp/sp/cp for display (custom loot stores value_cp). No pp: prices read
// in gp, like the books.
export function cpToCoins(cp) {
  return { gp: Math.floor(cp / 100), sp: Math.floor((cp % 100) / 10), cp: cp % 10 }
}

// The prefilled sale price for the whole stack, in copper: unit price × qty ×
// sale_percent (the API already pins pure treasure at 100). The unit price is the
// item's realized value_cp, else the ref's composed price_cp, freeform loot's value_cp,
// or entryCp (the pfsrd2 entry's price, which the caller resolves). null when nothing
// has a fixed price, so the GM types the amount. A unit can be a fraction of a copper (a
// sling bullet is 0.1 cp), so only the total is floored, clear of float error (0.999…9 is 1).
export function saleOfferCp(item, entryCp) {
  const ref = item.ref || {}
  const unit = item.value_cp ?? ref.price_cp ?? (ref.base ? null : ref.json?.value_cp) ?? entryCp
  if (unit == null) return null
  return Math.floor((unit * (item.qty || 1) * (item.sale_percent ?? 100)) / 100 + 1e-6)
}

// An entry's version names (stat_block.variants), e.g. Healing Potion's Minor..Major.
export function variantNames(data) {
  const v = data?.stat_block?.variants
  return Array.isArray(v) ? v.map((x) => x?.name).filter(Boolean) : []
}

// The ItemCard index of an item's chosen variant (the API stores it by name, as
// EB sends it), or -1 for the base item or a name the entry no longer has.
export function variantIndex(data, name) {
  if (!name) return -1
  const variants = data?.stat_block?.variants
  return Array.isArray(variants) ? variants.findIndex((v) => v?.name === name) : -1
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

// One readable line for a Move coins result (s9rv.10), instead of signed
// per-owner rows ("Party pool: -5 sp"). A split that moved nothing is the
// caller's case: it has no allocations.
export function moveSummary(entry, chars) {
  const rows = allocationRows(entry, chars)
  const got = rows.filter((r) => r.owner !== POOL)
  const amt = formatCurrency(entry.coins)
  if (entry.kind === 'split') {
    // What left the pool: the server keeps an uneven remainder there (EvenSplit).
    const debit = rows.find((r) => r.owner === POOL)?.coins || {}
    const moved = formatCurrency(Object.fromEntries(Object.entries(debit).map(([d, n]) => [d, -n])))
    const rest = moved === amt ? '' : ` The rest of ${amt} stays in the pool.`
    // EvenSplit gives everyone the same share, so the first one is everyone's.
    return `Split ${moved} from the pool: ${formatCurrency(got[0]?.coins)} each to ${got.map((r) => r.name).join(', ')}.${rest}`
  }
  if (entry.kind === 'assign') return `Gave ${amt} from the pool to ${got.map((r) => r.name).join(', ')}.`
  // An adjust can target the pool itself, so its one row is named whoever it is.
  if (entry.kind === 'adjust') return `Adjusted ${rows.map((r) => r.name).join(', ')} by ${amt}.`
  return `${amt} moved.`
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

// The owners this viewer may act for in trades. The API has no user→character
// mapping yet (any member may claim any side), so this is the UI's restriction,
// not enforcement: a player acts for their own characters, the GM for everyone.
export function myOwners(chars, sub, isGM) {
  if (isGM) return [POOL, ...chars.map((c) => c.owner)]
  return chars.filter((c) => isMine(c, sub)).map((c) => c.owner)
}

// Which buttons an open trade gets for this viewer: the receiving side accepts or
// declines, the offering side cancels. Resolved trades get none.
export function tradeActions(trade, mine) {
  if (trade.status !== 'offered') return []
  const out = []
  if (mine.includes(trade.to)) out.push('accept', 'decline')
  if (mine.includes(trade.from)) out.push('cancel')
  return out
}

// The POST /trades body, or { error }. The API re-checks ownership and coverage
// at offer and accept time; this only shapes the request and refuses what it 400s.
export function tradeBody({ from, to, lines, coins, note }, clientUlid) {
  if (!from || !to) return { error: 'Pick who gives and who receives.' }
  if (from === to) return { error: 'A trade needs two different sides.' }
  const c = {}
  for (const d of MOVE_DENOMS) {
    const v = coinField(coins[d])
    if (v === null) return { error: 'Coin amounts must be whole numbers, 0 or more.' }
    if (v) c[d] = v
  }
  const items = (lines || []).filter((l, i, all) => all.findIndex((x) => x.id === l.id) === i)
  if (!items.length && !Object.keys(c).length) return { error: 'Offer at least one item or some coins.' }
  const body = { from, to, coins: c, client_ulid: clientUlid }
  if (items.length) body.items = items
  if (note?.trim()) body.note = note.trim()
  return { body }
}

// The trade lines for offering n of a stack's items: whole items first, then part
// of one ({ id, qty }), so the player only ever picks a count. (nwfu)
export function pickLines(lots, n) {
  const out = []
  for (const l of lots || []) {
    if (n <= 0) break
    const q = l.qty || 1
    out.push(q <= n ? { id: l.id } : { id: l.id, qty: n })
    n -= Math.min(q, n)
  }
  return out
}

// An offer answered with a different trade than the one just sent: the
// client_ulid replayed an earlier offer that had landed, and edits weren't applied.
// The API pins a whole line to the item's qty, so only sent qtys are compared.
export function isStaleTrade(body, trade) {
  if (!trade || trade.from !== body.from || trade.to !== body.to) return true
  if (MOVE_DENOMS.some((d) => (body.coins[d] || 0) !== (trade.coins?.[d] || 0))) return true
  if ((body.note || '') !== (trade.note || '')) return true
  const ids = (list) => [...(list || [])].sort().join('|')
  if (ids((body.items || []).map((l) => l.id)) !== ids(trade.item_ids)) return true
  return (body.items || []).some((l) => l.qty && (trade.items || []).find((t) => t.id === l.id)?.qty !== l.qty)
}

// A trade's items by display name, from the treasure the viewer already has (so
// masking is whatever the API applied there). An id the list no longer has
// (moved or sold since) shows as "an item".
// Same names merge with their quantities summed: "Dagger ×16", not "Dagger, Dagger, …". (93b2)
// A line's own qty (what the trade moves) wins over the item's current qty. (nwfu)
export function tradeItemNames(trade, items) {
  const counts = new Map()
  const lines = trade.items?.length ? trade.items : (trade.item_ids || []).map((id) => ({ id }))
  for (const l of lines) {
    const it = (items || []).find((x) => x.id === l.id)
    const text = it ? itemLabel(it).text : 'an item'
    counts.set(text, (counts.get(text) || 0) + (l.qty || it?.qty || 1))
  }
  return [...counts].map(([text, n]) => (n > 1 ? `${text} ×${n}` : text))
}

// The ledger as history rows, newest first: what happened, to whom, and which
// items. A release or sale with no allocations credited the pool (as Balances
// counts it); other kinds without allocations moved nothing.
export const LEDGER_KINDS = {
  release: 'Treasure added',
  sale: 'Sold',
  split: 'Split',
  assign: 'Assigned',
  adjust: 'Adjusted',
  trade: 'Trade',
  relink: 'Linked to Let’s Roll',
}

// The Trades panel's latest list if it belongs to this campaign, else null (not loaded).
export const tradesFor = (state, gameID) => (state?.gameID === gameID ? state.list : null)

const neg = (c) => Object.fromEntries(MOVE_DENOMS.map((d) => [d, -(c?.[d] || 0)]))

export function ledgerRows(ledger, items, chars, trades) {
  const accepted = (trades || []).filter((t) => t.status === 'accepted')
  // An accepted trade's coin entry (note "trade <id>") is replaced by the trade's own row.
  const tradeNotes = new Set(accepted.map((t) => `trade ${t.id}`))
  const rows = (ledger || [])
    .filter((e) => !(e.kind === 'trade' && tradeNotes.has(e.note)))
    .map((e) => {
      let moves = allocationRows(e, chars)
      if (!moves.length && (e.kind === 'release' || e.kind === 'sale')) {
        moves = [{ owner: POOL, name: 'Party pool', coins: e.coins }]
      }
      return { id: e.id, at: e.at, label: LEDGER_KINDS[e.kind] || e.kind, who: '', items: tradeItemNames(e, items), moves, note: e.note || '' }
    })
  for (const t of accepted) {
    rows.push({
      id: `trade:${t.id}`,
      at: t.resolved_at || t.created_at,
      label: t.from === POOL ? 'Given' : 'Trade',
      who: `${ownerName(t.from, chars)} → ${ownerName(t.to, chars)}`,
      items: tradeItemNames(t, items),
      moves: allocationRows({ allocations: [{ owner: t.from, coins: neg(t.coins) }, { owner: t.to, coins: t.coins }] }, chars),
      note: t.note || '',
    })
  }
  // Item events the ledger and trades don't carry: identifies, and GM moves from the
  // item's owner picker (their note is the new owner; a trade's says "trade <id>").
  for (const it of items || []) {
    ;(it.history || []).forEach((ev, i) => {
      const row = { id: `${it.id}:${i}`, at: ev.at, who: '', items: [itemLabel(it).text], moves: [], note: '' }
      if (ev.kind === 'identified') rows.push({ ...row, label: 'Identified' })
      else if (ev.kind === 'relinked') {
        // The note is "<old owner> → <new owner>" (32oq.3).
        const [from, to] = (ev.note || '').split(' → ')
        rows.push({ ...row, label: 'Linked', who: to ? `${ownerName(from, chars)} → ${ownerName(to, chars)}` : '' })
      }
      else if (ev.kind === 'assigned' && !ev.note?.startsWith('trade ')) {
        const owner = ev.note === POOL || ev.note?.startsWith('CHARACTER#')
        // A GM's free-form note can name a masked item; the API doesn't mask history, so drop it here.
        rows.push({ ...row, label: 'Moved', who: owner ? `to ${ownerName(ev.note, chars)}` : '', note: owner || isHidden(it) ? '' : ev.note || '' })
      }
    })
  }
  for (const r of rows) r.moves = r.moves.filter((m) => formatCurrency(m.coins) !== '—')
  // By time, parsed (Go trims trailing zeros, so the at strings don't sort), then
  // by id. Not by id alone: client ULIDs are minted when a form opens.
  return rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0))
}

export const MAX_RELEASE_ITEMS = 99 // party-treasure-api's model.MaxReleaseItems

// The intake lines with one line's fields patched, found by id, not index: a line's
// version list can arrive after a line above it was removed. fields may be a function
// of the line, for a lookup that lands after the GM has typed.
export function patchLine(lines, id, fields) {
  return lines.map((l) => (l.id === id ? { ...l, ...(typeof fields === 'function' ? fields(l) : fields) } : l))
}

// The fields a picked line takes from its looked-up entry. qty counts single pieces but
// the books sell arrows in tens, so an untouched 1 becomes a full pack, as in
// encounter-builder (755a). packed: the qty is ours, not the GM's.
export const entryFields = (entry) => (line) => {
  const pack = packSize(entry)
  return { variants: variantNames(entry), ...(pack > 1 && String(line.qty) === '1' ? { qty: String(pack), packed: true } : {}) }
}

// Takes a line's item off; a pack size the GM never changed goes with it.
export const noItem = (line) => ({ ref: null, name: '', variant: '', variants: null, packed: false, ...(line.packed ? { qty: '1' } : {}) })

// One empty intake line. ref stays null until the GM picks a catalog item or makes
// it custom ({ json: { name, value_cp } }, encounter-builder's freeform shape).
export function blankLine() {
  return { ref: null, name: '', qty: '1', masked: false, mask_label: '', identify_dc: '', sale_class: 'normal', value_gp: '' }
}

// gp text → whole copper, or null when blank (an unvalued custom item) or invalid.
// undefined means invalid, so the caller can tell the two apart.
function gpToCp(text) {
  const s = String(text ?? '').trim()
  if (s === '') return null
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return undefined
  return Math.round(Number(s) * 100)
}

// The POST /releases body for the GM's intake form, or { error }. Shapes and checks
// only what the API would 400 on; the server makes the items (pool-owned, held, at
// the party's sale percent).
export function releaseBody({ lines, coins }, clientUlid) {
  if (lines.length > MAX_RELEASE_ITEMS) return { error: `At most ${MAX_RELEASE_ITEMS} items at a time.` }
  const items = []
  for (const [i, l] of lines.entries()) {
    const n = i + 1
    if (!l.ref) return { error: `Item ${n}: pick an item, or remove the line.` }
    const custom = !entryKey(l.ref)
    const name = (l.name || '').trim()
    if (custom && !name) return { error: `Item ${n}: give the custom item a name.` }
    // null: the lookup that knows its versions and pack size isn't back yet.
    if (!custom && l.variants === null) return { error: `Item ${n}: still looking it up. Try again in a moment.` }
    const qty = coinField(l.qty)
    if (!qty) return { error: `Item ${n}: quantity must be a whole number, 1 or more.` }
    const it = { ref: l.ref, name, qty, masked: !!l.masked, sale_class: l.sale_class || 'normal' }
    // An entry with several versions (Healing Potion: Minor..Major) needs one, as in
    // encounter-builder: the base item has no single price. variants is the loaded list.
    if (!custom && l.variants?.length > 1 && !l.variant) return { error: `Item ${n}: pick a version.` }
    // The version's name is the item's name ("Healing Potion (Minor)"), so lists show it.
    if (!custom && l.variant) Object.assign(it, { variant: l.variant, name: l.variant })
    if (custom) {
      const cp = gpToCp(l.value_gp)
      if (cp === undefined) return { error: `Item ${n}: value must be a number of gp.` }
      it.ref = { json: { name, value_cp: cp } }
    }
    if (it.masked) {
      const dc = coinField(l.identify_dc)
      if (dc === null) return { error: `Item ${n}: identify DC must be a whole number.` }
      if (dc) it.identify_dc = dc
      if (l.mask_label?.trim()) it.mask_label = l.mask_label.trim()
    }
    items.push(it)
  }
  const c = {}
  for (const d of MOVE_DENOMS) {
    const v = coinField(coins[d])
    if (v === null) return { error: 'Coin amounts must be whole numbers, 0 or more.' }
    if (v) c[d] = v
  }
  if (!items.length && !Object.keys(c).length) return { error: 'Add an item or some coins.' }
  return { body: { client_ulid: clientUlid, items, coins: c } }
}

// A release answered with a different one than just sent: the client_ulid replayed
// an earlier attempt that had landed, so the GM's edits since weren't applied.
// Compares coins and every field the GM sets on each item (the server stores them
// as sent; omitted identify_dc/mask_label come back absent).
export function isStaleRelease(body, res) {
  if (MOVE_DENOMS.some((d) => (body.coins[d] || 0) !== (res.ledger.coins?.[d] || 0))) return true
  const key = (it) =>
    JSON.stringify([
      it.name,
      it.qty,
      !!it.masked,
      it.mask_label || '',
      it.identify_dc || 0,
      it.sale_class || 'normal',
      entryKey(it.ref) || '',
      it.ref?.json?.value_cp ?? null,
    ])
  const keys = (list) => list.map(key).sort().join('\n')
  return keys(body.items) !== keys(res.items)
}

// The settings PATCH for a typed sale percent: { body }, {} when it equals the
// saved value (nothing to save), or { error }.
export function salePercentBody(text, current) {
  const v = coinField(text)
  if (v === null || String(text ?? '').trim() === '' || v > 100) return { error: 'Sale percent must be a whole number from 0 to 100.' }
  if (v === current) return {}
  return { body: { default_sale_percent: v } }
}

// Catalog ids whose items have no name to show: encounter-builder releases pristine
// catalog items with an empty name. Only refs this viewer may fetch (refSource), so
// a player's hidden item is never looked up.
export function nameLookups(items, isGM) {
  const ids = new Set()
  for (const it of items || []) {
    if ((it.name || '').trim() || (it.variant || '').trim()) continue
    const src = refSource(it, isGM)
    if (src.kind === 'fetch') ids.add(src.id)
  }
  return [...ids]
}

// Items with each empty name filled from the released variant (its name is the
// full version, e.g. "Striking (Greater)") or else names ({ refSource id: name }).
export function withNames(items, names) {
  return (items || []).map((it) => {
    const name = (it.name || '').trim() ? null : (it.variant || '').trim() || names[entryKey(it.ref)]
    return name ? { ...it, name } : it
  })
}

// Looks up each id's catalog name with lookup(id) → { entry: { name } } and
// resolves to { names: { id: name }, failed: [id] }. A lookup that throws or
// answers without a name counts as failed; it never rejects.
export async function resolveNames(ids, lookup) {
  const results = await Promise.allSettled(ids.map((id) => lookup(id)))
  const names = {}
  const failed = []
  results.forEach((r, i) => {
    const name = r.status === 'fulfilled' ? r.value?.entry?.name : null
    if (typeof name === 'string' && name.trim()) names[ids[i]] = name
    else failed.push(ids[i])
  })
  return { names, failed }
}

export function withError(errors, id, msg) {
  const { [id]: _, ...rest } = errors
  return msg ? { ...rest, [id]: msg } : rest
}

// Only the errors whose trade is still open: a resolved trade's failure is
// stale once the user moves on, but an open row's (e.g. a 500) still matters.
export function onlyOpen(errors, openIds) {
  return Object.fromEntries(Object.entries(errors).filter(([id]) => openIds.includes(id)))
}

// The roster panel (okpe): the pool, every character and any other owner holding coins
// or items, each with its item count (sold ones only when shown). [{ owner, name, coins, count }]
export function rosterRows(balances, chars, items, showSold = false) {
  const rows = balanceRows(balances, chars).map((r) => ({ ...r, count: 0 }))
  for (const it of items || []) {
    if (it.status === 'sold' && !showSold) continue
    const owner = it.owner || POOL
    let row = rows.find((r) => r.owner === owner)
    if (!row) rows.push((row = { owner, name: ownerName(owner, chars), coins: undefined, count: 0 }))
    row.count += it.qty || 1
  }
  return rows
}

// Everyone's coins together, per denomination (the party total under the roster).
export function totalCoins(rows) {
  const t = {}
  for (const r of rows) for (const d of DENOMS) if (r.coins?.[d]) t[d] = (t[d] || 0) + r.coins[d]
  return t
}

// Up to two initials for an avatar stand-in ("Dungeon Master" → "DM", "frodo" → "FR").
export function initials(name) {
  const words = String(name || '?').trim().split(/\s+/)
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase()
}

// A stable avatar colour (0–5) for a name, so a character keeps its colour.
export function avatarHue(name) {
  let h = 0
  for (const ch of String(name || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return h % 6
}
