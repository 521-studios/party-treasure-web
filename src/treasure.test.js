import { test } from 'node:test'
import assert from 'node:assert/strict'
import { itemPriceCp } from '@521studios/pfsrd2-display'
import {
  rosterRows,
  totalCoins,
  initials,
  avatarHue,
  rowFacts,
  entryFields,
  noItem,
  stackItems,
  replaceItem,
  itemLabel,
  matchesQuery,
  ownerOptions,
  ledgerRows,
  tradesFor,
  formatCurrency,
  formatBalance,
  balanceText,
  polledField,
  characters,
  ownerName,
  groupItems,
  balanceRows,
  refSource,
  variantIndex,
  variantNames,
  patchLine,
  withError,
  onlyOpen,
  cpToCoins,
  saleOfferCp,
  coinField,
  signedField,
  moveBody,
  allocationRows,
  moveSummary,
  isStaleReplay,
  myOwners,
  tradeActions,
  tradeBody,
  pickLines,
  isStaleTrade,
  tradeItemNames,
  blankLine,
  releaseBody,
  isStaleRelease,
  salePercentBody,
  MAX_RELEASE_ITEMS,
  nameLookups,
  withNames,
  resolveNames,
  POOL,
} from './treasure.js'

test('itemLabel uses the name when present', () => {
  assert.deepEqual(itemLabel({ name: '+1 Longsword', mask_label: 'a sword' }), {
    text: '+1 Longsword',
    isMasked: false,
  })
})

test('itemLabel marks a masked unidentified item (API already swapped name for the label)', () => {
  assert.deepEqual(itemLabel({ name: 'a glowing rod', masked: true, identified: false }), {
    text: 'a glowing rod',
    isMasked: true,
  })
  // Identified → no longer masked.
  assert.equal(itemLabel({ name: 'Wand', masked: true, identified: true }).isMasked, false)
})

test('itemLabel falls back to mask_label, then a placeholder', () => {
  assert.deepEqual(itemLabel({ name: '', mask_label: 'a glowing rod' }), {
    text: 'a glowing rod',
    isMasked: true,
  })
  assert.deepEqual(itemLabel({}), { text: 'Unknown item', isMasked: true })
})

test('formatCurrency omits zero denominations in pp→cp order', () => {
  assert.equal(formatCurrency({ pp: 1, gp: 12, sp: 5, cp: 0 }), '1 pp 12 gp 5 sp')
})

test('formatCurrency renders an em dash for empty/zero coins', () => {
  assert.equal(formatCurrency({ cp: 0, sp: 0, gp: 0, pp: 0 }), '—')
  assert.equal(formatCurrency(null), '—')
})

const members = [
  { user_id: 7, username: 'devon', character_id: 11, character_name: 'Valeros' },
  { user_id: 7, username: 'devon', character_id: 12, character_name: 'Kyra' },
  { user_id: 9, username: 'sam', character_id: 13, character_name: '' },
]
const chars = characters(members)

test('characters maps the roster to owner keys, falling back to username', () => {
  assert.deepEqual(chars[0], { owner: 'CHARACTER#11', name: 'Valeros', userId: '7', principalId: null })
  assert.equal(chars[2].name, 'sam')
})

test('ownerName resolves pool, characters, and unknown owners', () => {
  assert.equal(ownerName('POOL', chars), 'Party pool')
  assert.equal(ownerName('CHARACTER#12', chars), 'Kyra')
  assert.equal(ownerName('CHARACTER#99', chars), 'CHARACTER#99')
})

test('groupItems splits mine (all my characters) / pool / others and drops sold', () => {
  const items = [
    { id: 'a', owner: 'POOL', status: 'held' },
    { id: 'b', owner: 'CHARACTER#11', status: 'assigned' },
    { id: 'c', owner: 'CHARACTER#12', status: 'assigned' },
    { id: 'd', owner: 'CHARACTER#13', status: 'assigned' },
    { id: 'e', owner: 'POOL', status: 'sold' },
    { id: 'f', status: 'held' }, // no owner → pool
  ]
  const g = groupItems(items, chars, '7')
  assert.deepEqual(g.mine.map((i) => i.id), ['b', 'c'])
  assert.deepEqual(g.pool.map((i) => i.id), ['a', 'f'])
  assert.deepEqual(g.others.map((i) => i.id), ['d'])
  assert.equal(g.mineShowsOwner, true) // two characters: My items says which one holds it
  assert.equal(groupItems(items, chars, '9').mineShowsOwner, false) // one character: rows show status
  // A GM with no character: nothing is "mine".
  assert.equal(groupItems(items, chars, '1').mine.length, 0)
  assert.equal(groupItems(items, chars, '1').mineShowsOwner, false)
  // showSold keeps a sold item with the owner who sold it.
  const s = groupItems([...items, { id: 'g', owner: 'CHARACTER#11', status: 'sold' }], chars, '7', true)
  assert.deepEqual(s.pool.map((i) => i.id), ['a', 'e', 'f'])
  assert.deepEqual(s.mine.map((i) => i.id), ['b', 'c', 'g'])
})

test('groupItems: a missing sub or user_id never matches (no "null" === "null")', () => {
  const orphans = characters([{ user_id: null, character_id: 20, character_name: 'Ghost' }])
  const items = [{ id: 'g', owner: 'CHARACTER#20', status: 'assigned' }]
  assert.equal(orphans[0].userId, null)
  assert.deepEqual(characters([{ user_id: 7, character_id: null }]), []) // no CHARACTER#null
  assert.equal(groupItems(items, orphans, null).mine.length, 0)
  assert.equal(groupItems(items, orphans, undefined).mine.length, 0)
  assert.equal(groupItems(items, orphans, 'null').mine.length, 0)
})

test('balanceRows: pool first, every character, then ledger-only owners', () => {
  const rows = balanceRows({ POOL: { gp: 5 }, 'CHARACTER#11': { gp: 1 }, 'CHARACTER#50': { cp: 3 } }, chars)
  assert.deepEqual(rows.map((r) => r.owner), ['POOL', 'CHARACTER#11', 'CHARACTER#12', 'CHARACTER#13', 'CHARACTER#50'])
  assert.equal(rows[4].name, 'Former character') // a ledger-only key never shows raw
  assert.equal(rows[2].coins, undefined) // no ledger entry yet → shown as —
  assert.equal(balanceRows(null, []).length, 1)
  // A linked character's old key, netted to zero, isn't shown.
  assert.deepEqual(balanceRows({ 'CHARACTER#hero': { gp: 0, cp: 0 } }, []).map((r) => r.owner), ['POOL'])
})

test('refSource picks fetch / json / custom / hidden by ref shape', () => {
  assert.deepEqual(refSource({ ref: { game_id: 'Equipment:1' } }, false), { kind: 'fetch', id: 'Equipment:1' })
  assert.deepEqual(refSource({ ref: { entry_id: 'e1', game_id: 'Equipment:1' } }, false), { kind: 'fetch', id: 'e1' })
  const j = { name: '+1 Striking Longsword' }
  assert.deepEqual(refSource({ ref: { base: { game_id: 'Equipment:1' }, json: j } }, false), { kind: 'json', data: j })
  assert.deepEqual(refSource({ ref: { json: { name: 'peridot', value_cp: 500 } } }, false).kind, 'custom')
  // An empty ref on a visible item is "nothing to show", not a masked card.
  assert.deepEqual(refSource({ ref: {} }, false), { kind: 'none' })
  assert.deepEqual(refSource({ ref: {} }, true), { kind: 'none' })
  assert.deepEqual(refSource({}, true), { kind: 'none' })
  // A hidden item with its ref blanked (what a player actually gets) stays hidden.
  assert.deepEqual(refSource({ masked: true, identified: false, ref: {} }, false), { kind: 'hidden' })
})

test('refSource fails closed: a non-GM never resolves a masked unidentified item', () => {
  const leaked = { masked: true, identified: false, ref: { game_id: 'Equipment:1' } }
  assert.deepEqual(refSource(leaked, false), { kind: 'hidden' })
  assert.equal(refSource(leaked, true).kind, 'fetch') // the GM sees the real item
  assert.equal(refSource({ ...leaked, identified: true }, false).kind, 'fetch')
})

test('cpToCoins breaks copper into gp/sp/cp', () => {
  assert.deepEqual(cpToCoins(1234), { gp: 12, sp: 3, cp: 4 })
  assert.equal(formatCurrency(cpToCoins(500)), '5 gp')
})

test('replaceItem swaps only the matching item and keeps the rest of the state', () => {
  const data = { items: [{ id: 'a', name: 'x' }, { id: 'b', name: 'y' }], ledger: [1] }
  const out = replaceItem(data, { id: 'b', name: 'Ring', identified: true })
  assert.deepEqual(out.items, [{ id: 'a', name: 'x' }, { id: 'b', name: 'Ring', identified: true }])
  assert.deepEqual(out.ledger, [1])
  assert.equal(data.items[1].name, 'y') // not mutated
})

test('replaceItem leaves null state alone (campaign switched mid-update)', () => {
  assert.equal(replaceItem(null, { id: 'a' }), null)
})

test('saleOfferCp is unit price × qty × sale_percent, floored', () => {
  // Derived item: the ref's composed price_cp wins over the entry price.
  assert.equal(saleOfferCp({ ref: { price_cp: 1000, base: {}, json: {} }, qty: 2, sale_percent: 50 }, 99), 1000)
  // Catalog item: the caller's resolved entry price.
  assert.equal(saleOfferCp({ ref: { game_id: 'Equipment:1' }, qty: 1, sale_percent: 50 }, 333), 166)
  // Freeform loot: value_cp, at 100% (pure treasure).
  assert.equal(saleOfferCp({ ref: { json: { name: 'Ruby', value_cp: 5000 } }, qty: 3, sale_percent: 100 }, null), 15000)
  // A derived item's stat block value_cp is not a price; fall back to the entry.
  assert.equal(saleOfferCp({ ref: { base: {}, json: { value_cp: 7 } }, qty: 1, sale_percent: 100 }, 40), 40)
  // 0% is a real percent, not "unset".
  assert.equal(saleOfferCp({ ref: { price_cp: 1000 }, qty: 1, sale_percent: 0 }, null), 0)
  // No fixed price anywhere → null (the GM types it).
  assert.equal(saleOfferCp({ ref: { game_id: 'Equipment:1' }, qty: 1, sale_percent: 50 }, null), null)
})

test('coinField accepts blank or a whole number, rejects the rest', () => {
  assert.equal(coinField(''), 0)
  assert.equal(coinField(' 12 '), 12)
  assert.equal(coinField('-1'), null)
  assert.equal(coinField('1.5'), null)
  assert.equal(coinField('abc'), null)
})

test('signedField accepts a sign, rejects fractions and junk', () => {
  assert.equal(signedField(''), 0)
  assert.equal(signedField('-5'), -5)
  assert.equal(signedField('7'), 7)
  assert.equal(signedField('1.5'), null)
  assert.equal(signedField('--1'), null)
})

test('moveBody shapes a split, assign and adjust; drops zero denominations', () => {
  const coins = { pp: '', gp: '10', sp: '0', cp: '3' }
  assert.deepEqual(moveBody({ kind: 'split', coins, among: ['CHARACTER#1', 'CHARACTER#2'], note: ' loot ' }, 'U1'), {
    body: { kind: 'split', client_ulid: 'U1', coins: { gp: 10, cp: 3 }, among: ['CHARACTER#1', 'CHARACTER#2'], note: 'loot' },
  })
  assert.deepEqual(moveBody({ kind: 'assign', coins, to: 'CHARACTER#1' }, 'U2').body, {
    kind: 'assign', client_ulid: 'U2', coins: { gp: 10, cp: 3 }, to: 'CHARACTER#1',
  })
  assert.deepEqual(moveBody({ kind: 'adjust', coins: { gp: '-4' }, owner: POOL }, 'U3').body, {
    kind: 'adjust', client_ulid: 'U3', coins: { gp: -4 }, owner: POOL,
  })
})

test('moveBody refuses what the API would 400', () => {
  const none = { pp: '', gp: '0', sp: '', cp: '' }
  assert.ok(moveBody({ kind: 'split', coins: none, among: ['CHARACTER#1'] }, 'U').error) // all zero
  assert.ok(moveBody({ kind: 'split', coins: { gp: '-1' }, among: ['CHARACTER#1'] }, 'U').error) // negative split
  assert.ok(moveBody({ kind: 'assign', coins: { gp: '-1' }, to: 'CHARACTER#1' }, 'U').error) // negative assign
  assert.ok(moveBody({ kind: 'split', coins: { gp: '1' }, among: [] }, 'U').error)
  assert.ok(moveBody({ kind: 'assign', coins: { gp: '1' } }, 'U').error)
  assert.ok(moveBody({ kind: 'adjust', coins: { gp: '1' } }, 'U').error)
  assert.ok(moveBody({ kind: 'bogus', coins: { gp: '1' } }, 'U').error)
})

test('allocationRows names the server allocations; an indivisible split is empty', () => {
  const chars = [{ owner: 'CHARACTER#1', name: 'Ezren' }]
  assert.deepEqual(
    allocationRows({ allocations: [{ owner: POOL, coins: { gp: -2 } }, { owner: 'CHARACTER#1', coins: { gp: 2 } }] }, chars),
    [
      { owner: POOL, name: 'Party pool', coins: { gp: -2 } },
      { owner: 'CHARACTER#1', name: 'Ezren', coins: { gp: 2 } },
    ],
  )
  assert.deepEqual(allocationRows({ kind: 'split', coins: { cp: 1 } }, chars), [])
})

test('moveSummary says each move in one line, with the real split amount', () => {
  const chars = [{ owner: 'CHARACTER#1', name: 'Ezren' }, { owner: 'CHARACTER#2', name: 'Merisiel' }]
  const sp = (n) => ({ cp: 0, sp: n, gp: 0, pp: 0 }) // the server echoes all four denominations
  const split = (asked, each) => ({
    kind: 'split',
    coins: sp(asked),
    allocations: [{ owner: POOL, coins: sp(-each * 2) }, { owner: 'CHARACTER#1', coins: sp(each) }, { owner: 'CHARACTER#2', coins: sp(each) }],
  })
  assert.equal(moveSummary(split(4, 2), chars), 'Split 4 sp from the pool: 2 sp each to Ezren, Merisiel.')
  assert.equal(moveSummary(split(5, 2), chars), 'Split 4 sp from the pool: 2 sp each to Ezren, Merisiel. The rest of 5 sp stays in the pool.')
  const assign = { kind: 'assign', coins: { gp: 2 }, allocations: [{ owner: POOL, coins: { gp: -2 } }, { owner: 'CHARACTER#2', coins: { gp: 2 } }] }
  assert.equal(moveSummary(assign, chars), 'Gave 2 gp from the pool to Merisiel.')
  const adjust = { kind: 'adjust', coins: { gp: -1 }, allocations: [{ owner: 'CHARACTER#1', coins: { gp: -1 } }] }
  assert.equal(moveSummary(adjust, chars), 'Adjusted Ezren by -1 gp.')
  const poolAdjust = { kind: 'adjust', coins: { sp: 3 }, allocations: [{ owner: POOL, coins: { sp: 3 } }] }
  assert.equal(moveSummary(poolAdjust, chars), 'Adjusted Party pool by 3 sp.')
})

test('isStaleReplay spots a replayed earlier move, not the one just sent', () => {
  const body = { kind: 'split', coins: { gp: 10, cp: 3 } }
  // The server echoes all four denominations, zeros included.
  assert.equal(isStaleReplay(body, { kind: 'split', coins: { pp: 0, gp: 10, sp: 0, cp: 3 } }), false)
  assert.equal(isStaleReplay(body, { kind: 'split', coins: { pp: 0, gp: 100, sp: 0, cp: 3 } }), true)
  assert.equal(isStaleReplay(body, { kind: 'assign', coins: { gp: 10, cp: 3 } }), true)
  assert.equal(isStaleReplay({ kind: 'adjust', coins: { gp: -4 } }, { kind: 'adjust', coins: { gp: -4 } }), false)
})

test('isStaleReplay also spots a replay with other recipients or note', () => {
  const pool = (gp) => ({ owner: POOL, coins: { gp: -gp } })
  const to = (o, gp) => ({ owner: o, coins: { gp } })
  const assign = { kind: 'assign', coins: { gp: 5 }, to: 'CHARACTER#2' }
  assert.equal(isStaleReplay(assign, { kind: 'assign', coins: { gp: 5 }, allocations: [pool(5), to('CHARACTER#2', 5)] }), false)
  assert.equal(isStaleReplay(assign, { kind: 'assign', coins: { gp: 5 }, allocations: [pool(5), to('CHARACTER#1', 5)] }), true)

  const split = { kind: 'split', coins: { gp: 4 }, among: ['CHARACTER#1', 'CHARACTER#2'] }
  const twoWay = [pool(4), to('CHARACTER#2', 2), to('CHARACTER#1', 2)] // order doesn't matter
  assert.equal(isStaleReplay(split, { kind: 'split', coins: { gp: 4 }, allocations: twoWay }), false)
  assert.equal(isStaleReplay({ ...split, among: ['CHARACTER#1'] }, { kind: 'split', coins: { gp: 4 }, allocations: twoWay }), true)
  // A split that moved nothing has no recipients to compare.
  assert.equal(isStaleReplay(split, { kind: 'split', coins: { gp: 4 } }), false)

  const adjust = { kind: 'adjust', coins: { gp: -1 }, owner: POOL }
  assert.equal(isStaleReplay(adjust, { kind: 'adjust', coins: { gp: -1 }, allocations: [{ owner: POOL, coins: { gp: -1 } }] }), false)
  assert.equal(isStaleReplay(adjust, { kind: 'adjust', coins: { gp: -1 }, allocations: [{ owner: 'CHARACTER#1', coins: { gp: -1 } }] }), true)

  assert.equal(isStaleReplay({ ...assign, note: 'ruby' }, { kind: 'assign', coins: { gp: 5 }, note: 'gem', allocations: [pool(5), to('CHARACTER#2', 5)] }), true)
})

test('myOwners: a player acts for their own characters, the GM for everyone', () => {
  const chars = [
    { owner: 'CHARACTER#1', userId: '7' },
    { owner: 'CHARACTER#2', userId: '8' },
  ]
  assert.deepEqual(myOwners(chars, 7, false), ['CHARACTER#1'])
  assert.deepEqual(myOwners(chars, '9', false), [])
  assert.deepEqual(myOwners(chars, null, false), [])
  assert.deepEqual(myOwners(chars, null, true), [POOL, 'CHARACTER#1', 'CHARACTER#2'])
})

test('auth-service sign-ups match on principal_id; the user id still matches (cy73.29)', () => {
  const ulid = '01JF0000000000000000000000'
  const roster = characters([
    { user_id: 7, principal_id: '7', character_id: 1, character_name: 'Ezren' }, // migrated
    { user_id: 9, principal_id: ulid, character_id: 2, character_name: 'Seoni' }, // sign-up
    { user_id: 8, character_id: 3, character_name: 'Merisiel' }, // lets-roll without principal_id
  ])
  assert.equal(roster[1].principalId, ulid)
  assert.deepEqual(myOwners(roster, ulid, false), ['CHARACTER#2'])
  assert.deepEqual(myOwners(roster, '9', false), ['CHARACTER#2']) // Doorkeeper token (prod)
  assert.deepEqual(myOwners(roster, '7', false), ['CHARACTER#1'])
  assert.deepEqual(myOwners(roster, '8', false), ['CHARACTER#3'])
  assert.deepEqual(myOwners(roster, '', false), [])
  assert.deepEqual(myOwners(characters([{ user_id: 0, character_id: 5 }]), '0', false), []) // matches the API
  const items = [{ id: 'x', owner: 'CHARACTER#2', status: 'assigned' }]
  assert.deepEqual(groupItems(items, roster, ulid).mine.map((i) => i.id), ['x'])
  assert.equal(groupItems(items, roster, '01JFOTHER0000000000000000').mine.length, 0)
})

test('tradeActions: the receiver accepts or declines, the offerer cancels, resolved gets none', () => {
  const t = { from: 'CHARACTER#1', to: 'CHARACTER#2', status: 'offered' }
  assert.deepEqual(tradeActions(t, ['CHARACTER#2']), ['accept', 'decline'])
  assert.deepEqual(tradeActions(t, ['CHARACTER#1']), ['cancel'])
  assert.deepEqual(tradeActions(t, ['CHARACTER#3']), [])
  assert.deepEqual(tradeActions(t, [POOL, 'CHARACTER#1', 'CHARACTER#2']), ['accept', 'decline', 'cancel'])
  assert.deepEqual(tradeActions({ ...t, status: 'accepted' }, ['CHARACTER#2']), [])
})

test('tradeBody shapes an offer and refuses what the API would 400', () => {
  assert.deepEqual(
    tradeBody({ from: 'CHARACTER#1', to: POOL, lines: [{ id: 'I1' }, { id: 'I1' }, { id: 'I2', qty: 3 }], coins: { gp: '5', sp: '' }, note: ' gift ' }, 'U1'),
    { body: { from: 'CHARACTER#1', to: POOL, coins: { gp: 5 }, client_ulid: 'U1', items: [{ id: 'I1' }, { id: 'I2', qty: 3 }], note: 'gift' } },
  )
  assert.deepEqual(tradeBody({ from: 'A', to: 'B', lines: [], coins: { gp: '2' } }, 'U').body.items, undefined)
  assert.ok(tradeBody({ from: 'A', to: 'A', coins: { gp: '1' } }, 'U').error)
  assert.ok(tradeBody({ from: '', to: 'B', coins: { gp: '1' } }, 'U').error)
  assert.ok(tradeBody({ from: 'A', to: 'B', coins: { gp: '-1' } }, 'U').error)
  assert.ok(tradeBody({ from: 'A', to: 'B', lines: [], coins: { gp: '0' } }, 'U').error)
})

test('pickLines: whole items first, then part of one; never more than asked', () => {
  const lots = [{ id: 'a', qty: 2 }, { id: 'b', qty: 2 }, { id: 'c', qty: 1 }]
  assert.deepEqual(pickLines(lots, 5), [{ id: 'a' }, { id: 'b' }, { id: 'c' }])
  assert.deepEqual(pickLines(lots, 3), [{ id: 'a' }, { id: 'b', qty: 1 }])
  assert.deepEqual(pickLines(lots, 1), [{ id: 'a', qty: 1 }])
  assert.deepEqual(pickLines(lots, 0), [])
  assert.deepEqual(pickLines([{ id: 'x' }], 1), [{ id: 'x' }]) // qty missing = 1
})

test('isStaleTrade spots a replayed earlier offer', () => {
  const body = { from: 'A', to: 'B', coins: { gp: 5 }, items: [{ id: 'I2' }, { id: 'I1', qty: 2 }] }
  const same = { from: 'A', to: 'B', coins: { cp: 0, sp: 0, gp: 5, pp: 0 }, item_ids: ['I1', 'I2'], items: [{ id: 'I1', qty: 2 }, { id: 'I2', qty: 4 }] }
  assert.equal(isStaleTrade(body, same), false)
  assert.equal(isStaleTrade(body, { ...same, to: 'C' }), true)
  assert.equal(isStaleTrade(body, { ...same, coins: { gp: 50 } }), true)
  assert.equal(isStaleTrade(body, { ...same, item_ids: ['I1'] }), true)
  assert.equal(isStaleTrade(body, { ...same, items: [{ id: 'I1', qty: 3 }, { id: 'I2', qty: 4 }] }), true) // a different part
  assert.equal(isStaleTrade({ ...body, note: 'x' }, same), true)
  assert.equal(isStaleTrade({ from: 'A', to: 'B', coins: { gp: 1 } }, { from: 'A', to: 'B', coins: { gp: 1 } }), false)
})

test('tradeItemNames uses the viewer\'s own (already masked) items', () => {
  const items = [
    { id: 'I1', name: 'Longsword' },
    { id: 'I2', name: 'a glowing rod', masked: true, identified: false },
  ]
  assert.deepEqual(tradeItemNames({ item_ids: ['I1', 'I2', 'GONE'] }, items), ['Longsword', 'a glowing rod', 'an item'])
  assert.deepEqual(tradeItemNames({}, items), [])
  const lots = [{ id: 'D1', name: 'Dagger', qty: 2 }, { id: 'D2', name: 'Dagger', qty: 2 }, { id: 'D3', name: 'Dagger' }]
  assert.deepEqual(tradeItemNames({ item_ids: ['D1', 'D2', 'D3', 'I1'] }, [...items, ...lots]), ['Dagger ×5', 'Longsword'])
  // A line's own qty is what the trade moves, not what the item holds now.
  assert.deepEqual(tradeItemNames({ item_ids: ['D1', 'D2'], items: [{ id: 'D1', qty: 1 }, { id: 'D2', qty: 2 }] }, lots), ['Dagger ×3'])
})

const cat = (fields = {}) => ({ ...blankLine(), ref: { game_id: 'Equipment:1' }, name: 'Rope', ...fields })
const custom = (fields = {}) => ({ ...blankLine(), ref: { json: {} }, name: 'Peridot', ...fields })
const noCoins = { pp: '', gp: '', sp: '', cp: '' }

test('releaseBody shapes catalog, custom and masked items plus coins', () => {
  const lines = [
    cat({ qty: '2' }),
    custom({ value_gp: '12.5', sale_class: 'pure_treasure' }),
    cat({ masked: true, mask_label: ' a glowing rod ', identify_dc: '18' }),
    custom({ name: ' Trophy ' }),
  ]
  const { body, error } = releaseBody({ lines, coins: { ...noCoins, gp: '30', cp: '0' } }, 'U1')
  assert.equal(error, undefined)
  assert.deepEqual(body, {
    client_ulid: 'U1',
    coins: { gp: 30 },
    items: [
      { ref: { game_id: 'Equipment:1' }, name: 'Rope', qty: 2, masked: false, sale_class: 'normal' },
      { ref: { json: { name: 'Peridot', value_cp: 1250 } }, name: 'Peridot', qty: 1, masked: false, sale_class: 'pure_treasure' },
      { ref: { game_id: 'Equipment:1' }, name: 'Rope', qty: 1, masked: true, sale_class: 'normal', identify_dc: 18, mask_label: 'a glowing rod' },
      { ref: { json: { name: 'Trophy', value_cp: null } }, name: 'Trophy', qty: 1, masked: false, sale_class: 'normal' },
    ],
  })
})

test('releaseBody sends the chosen version and requires one when there are several', () => {
  const potion = (f) => cat({ variants: ['Healing Potion (Minor)', 'Healing Potion (Lesser)'], ...f })
  const { body } = releaseBody({ lines: [potion({ variant: 'Healing Potion (Minor)' })], coins: noCoins }, 'U')
  assert.equal(body.items[0].variant, 'Healing Potion (Minor)')
  assert.equal(body.items[0].name, 'Healing Potion (Minor)') // what the item lists show
  assert.equal(body.items[0].variants, undefined) // the loaded list stays client-side
  assert.match(releaseBody({ lines: [cat(), potion()], coins: noCoins }, 'U').error, /Item 2: pick a version/)
  // One version, or the lookup failed (no list): releases as the base, no variant.
  assert.equal(releaseBody({ lines: [cat({ variants: ['Only'] })], coins: noCoins }, 'U').body.items[0].variant, undefined)
  assert.equal(releaseBody({ lines: [cat()], coins: noCoins }, 'U').body.items[0].variant, undefined)
})

test('patchLine patches the line by id, so a late update survives a removal above it', () => {
  const lines = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  const afterRemove = lines.filter((l) => l.id !== 'a') // b is now at index 0
  assert.deepEqual(patchLine(afterRemove, 'c', { variants: ['X', 'Y'] }), [{ id: 'b' }, { id: 'c', variants: ['X', 'Y'] }])
  assert.deepEqual(patchLine(afterRemove, 'gone', { variants: [] }), afterRemove)
})

test('variantNames lists an entry\'s version names, or none', () => {
  assert.deepEqual(variantNames({ stat_block: { variants: [{ name: 'A' }, { name: 'B' }, {}] } }), ['A', 'B'])
  assert.deepEqual(variantNames({ stat_block: {} }), [])
  assert.deepEqual(variantNames(null), [])
})

test('releaseBody allows coins alone and drops mask fields on unmasked items', () => {
  assert.deepEqual(releaseBody({ lines: [], coins: { ...noCoins, sp: '4' } }, 'U').body, { client_ulid: 'U', items: [], coins: { sp: 4 } })
  const { body } = releaseBody({ lines: [cat({ mask_label: 'x', identify_dc: '9' })], coins: noCoins }, 'U')
  assert.equal(body.items[0].mask_label, undefined)
  assert.equal(body.items[0].identify_dc, undefined)
})

test('releaseBody refuses what the API would 400', () => {
  const err = (lines, coins = noCoins) => releaseBody({ lines, coins }, 'U').error
  assert.match(err([]), /item or some coins/)
  assert.match(err([{ ...blankLine() }]), /Item 1: pick an item/)
  assert.match(err([cat(), custom({ name: '  ' })]), /Item 2: .*name/)
  assert.match(err([cat({ qty: '0' })]), /quantity/)
  assert.match(err([cat({ qty: '' })]), /quantity/)
  assert.match(err([cat({ qty: '1.5' })]), /quantity/)
  assert.match(err([custom({ value_gp: 'ten' })]), /value/)
  assert.match(err([custom({ value_gp: '1.234' })]), /value/)
  assert.match(err([cat({ masked: true, identify_dc: '-1' })]), /identify DC/)
  assert.match(err([], { ...noCoins, gp: '-3' }), /whole numbers/)
  assert.match(err(Array.from({ length: MAX_RELEASE_ITEMS + 1 }, () => cat())), /At most 99/)
  assert.equal(err(Array.from({ length: MAX_RELEASE_ITEMS }, () => cat())), undefined)
})

test('isStaleRelease spots a replay of a different release', () => {
  const { body } = releaseBody(
    { lines: [cat({ qty: '2' }), custom({ value_gp: '3', masked: true, mask_label: 'gem', identify_dc: '15' })], coins: { ...noCoins, gp: '3' } },
    'U',
  )
  // What the API stores and echoes: the sent fields, plus server-owned ones.
  const echo = (it, extra = {}) => ({ id: 'I', owner: 'POOL', status: 'held', identified: false, sale_percent: 50, ...it, ...extra })
  const res = { ledger: { coins: { gp: 3 } }, items: [echo(body.items[1]), echo(body.items[0])] }
  assert.equal(isStaleRelease(body, res), false)
  assert.equal(isStaleRelease(body, { ...res, ledger: { coins: { gp: 4 } } }), true)
  assert.equal(isStaleRelease(body, { ...res, items: [res.items[0]] }), true)
  for (const changed of [
    { qty: 1 },
    { masked: true },
    { sale_class: 'pure_treasure' },
    { name: 'Other' },
    { ref: { game_id: 'Equipment:2' } },
  ]) {
    assert.equal(isStaleRelease(body, { ...res, items: [res.items[0], echo(body.items[0], changed)] }), true, JSON.stringify(changed))
  }
  for (const changed of [{ identify_dc: 16 }, { mask_label: 'rock' }, { ref: { json: { name: 'Peridot', value_cp: 301 } } }]) {
    assert.equal(isStaleRelease(body, { ...res, items: [echo(body.items[1], changed), res.items[1]] }), true, JSON.stringify(changed))
  }
})

test('releaseBody rounds gp to the nearest copper and drops a blank identify DC', () => {
  const { body } = releaseBody({ lines: [custom({ value_gp: '0.29' }), cat({ masked: true, identify_dc: '' })], coins: noCoins }, 'U')
  assert.equal(body.items[0].ref.json.value_cp, 29) // 0.29 * 100 is 28.999…
  assert.equal('identify_dc' in body.items[1], false)
})

test('salePercentBody accepts 0..100 whole numbers only', () => {
  assert.deepEqual(salePercentBody('0').body, { default_sale_percent: 0 })
  assert.deepEqual(salePercentBody(' 100 ').body, { default_sale_percent: 100 })
  for (const bad of ['', '101', '-1', '50.5', 'half']) assert.ok(salePercentBody(bad).error, bad)
  assert.deepEqual(salePercentBody(' 50', 50), {}) // unchanged: nothing to save
  assert.deepEqual(salePercentBody('0', 50).body, { default_sale_percent: 0 })
})

test('nameLookups asks only for unnamed catalog items this viewer may fetch, once each', () => {
  const items = [
    { name: '', ref: { game_id: 'Equipment:1' } },
    { name: '  ', ref: { game_id: 'Equipment:1' } }, // same id: one lookup
    { name: '', ref: { game_id: 'Equipment:2' }, masked: true }, // hidden from players
    { name: 'Rope', ref: { game_id: 'Equipment:3' } }, // already named
    { name: '', ref: { json: { name: 'Peridot' } } }, // custom: nothing to fetch
    { name: '', ref: {} },
    { name: ' \t', ref: { game_id: 'Equipment:4' } }, // whitespace only counts as unnamed
  ]
  assert.deepEqual(nameLookups(items, false), ['Equipment:1', 'Equipment:4'])
  assert.deepEqual(nameLookups(items, true), ['Equipment:1', 'Equipment:2', 'Equipment:4'])
  assert.deepEqual(nameLookups(undefined, true), [])
})

test('withNames fills only empty names, from the item own game_id', () => {
  const named = { id: 'a', name: 'Rope', ref: { game_id: 'Equipment:1' } }
  const blank = { id: 'b', name: '', ref: { game_id: 'Equipment:1' } }
  const noRef = { id: 'c', name: '', ref: {} }
  const unknown = { id: 'd', name: '', ref: { game_id: 'Equipment:9' } }
  const out = withNames([named, blank, noRef, unknown], { 'Equipment:1': 'Longsword', 'Equipment:9': null })
  assert.equal(out[0], named)
  assert.deepEqual(out[1], { ...blank, name: 'Longsword' })
  assert.equal(out[2], noRef)
  assert.equal(out[3], unknown) // looked up, no name came back
})

test('a released variant names the row and needs no catalog lookup', () => {
  const v = { id: 'v', name: '', variant: 'Striking (Greater)', ref: { game_id: 'Equipment:1' } }
  const named = { id: 'n', name: 'Rope', variant: 'Rope (Long)', ref: { game_id: 'Equipment:2' } }
  assert.deepEqual(nameLookups([v], true), [])
  const out = withNames([v, named], { 'Equipment:1': 'Striking' })
  assert.equal(out[0].name, 'Striking (Greater)')
  assert.equal(out[1], named) // an existing name still wins
})

test('resolveNames keeps found names and counts throws and nameless answers as failed', async () => {
  const answers = {
    a: { entry: { name: 'Rope' } },
    b: { entry: { name: '  ' } },
    c: { entry: {} },
    d: null,
  }
  const lookup = async (id) => {
    if (id === 'e') throw new Error('404')
    return answers[id]
  }
  const out = await resolveNames(['a', 'b', 'c', 'd', 'e'], lookup)
  assert.deepEqual(out, { names: { a: 'Rope' }, failed: ['b', 'c', 'd', 'e'] })
  assert.deepEqual(await resolveNames([], lookup), { names: {}, failed: [] })
})

test('variantIndex finds the released variant by name, else -1', () => {
  const data = { stat_block: { variants: [{ name: 'Striking' }, { name: 'Striking (Greater)' }] } }
  assert.equal(variantIndex(data, 'Striking (Greater)'), 1)
  assert.equal(variantIndex(data, 'Striking (Major)'), -1)
  assert.equal(variantIndex(data, ''), -1)
  assert.equal(variantIndex(data, undefined), -1)
  assert.equal(variantIndex({ stat_block: {} }, 'Striking'), -1)
  assert.equal(variantIndex(null, 'Striking'), -1)
  assert.equal(variantIndex({ stat_block: { variants: [{}] } }, undefined), -1)
  assert.equal(variantIndex({ stat_block: { variants: [null, { name: 'X' }] } }, 'X'), 1)
})

test('withError keeps one message per id and removes on null', () => {
  const a = withError({}, 't1', 'accept failed')
  const b = withError(a, 't2', 'decline failed')
  assert.deepEqual(b, { t1: 'accept failed', t2: 'decline failed' })
  assert.deepEqual(withError(b, 't1', null), { t2: 'decline failed' })
  assert.deepEqual(withError(b, 't1', 'again'), { t1: 'again', t2: 'decline failed' })
  assert.deepEqual(a, { t1: 'accept failed' }) // never mutates
})

test('onlyOpen drops errors for trades no longer open', () => {
  const errs = { t1: 'accept: 409', t2: 'decline: 500' }
  assert.deepEqual(onlyOpen(errs, ['t2', 't3']), { t2: 'decline: 500' })
  assert.deepEqual(onlyOpen(errs, []), {})
})

test('ownerOptions: pool first, then the roster; an unlisted current owner stays selectable', () => {
  const chars = [{ owner: 'CHARACTER#2', name: 'Aragorn', userId: '7' }]
  assert.deepEqual(ownerOptions(chars, 'POOL'), [
    { owner: 'POOL', name: 'Party pool' },
    { owner: 'CHARACTER#2', name: 'Aragorn' },
  ])
  assert.deepEqual(ownerOptions(chars, 'CHARACTER#9').map((o) => o.owner), ['POOL', 'CHARACTER#2', 'CHARACTER#9'])
  assert.deepEqual(ownerOptions(undefined, 'POOL').map((o) => o.owner), ['POOL'])
})

test('ledgerRows: trades, gives, identifies and GM moves join the ledger', () => {
  const chars = [{ owner: 'CHARACTER#2', name: 'Aragorn' }, { owner: 'CHARACTER#3', name: 'Frodo' }]
  const items = [
    { id: 'i1', name: 'Dagger', history: [{ at: '2026-11-13T09:00:00Z', kind: 'released' }, { at: '2026-11-13T10:00:00Z', kind: 'assigned', note: 'trade T1' }] },
    { id: 'i2', name: 'Healing Potion', identified: true, history: [{ at: '2026-11-13T11:00:00Z', kind: 'identified' }, { at: '2026-11-13T12:00:00Z', kind: 'assigned', note: 'trade T2' }] },
    { id: 'i3', name: 'red potion', masked: true, identified: true, history: [{ at: '2026-11-13T13:00:00Z', kind: 'assigned', note: 'CHARACTER#3' }, { at: '2026-11-13T13:30:00Z', kind: 'assigned', note: 'gm says' }] },
    { id: 'i4', name: 'odd rod', masked: true, history: [{ at: '2026-11-13T14:00:00Z', kind: 'assigned', note: 'POOL' }, { at: '2026-11-13T14:30:00Z', kind: 'assigned', note: 'it is the Ring of Fire' }] },
  ]
  const ledger = [{ id: 'L1', kind: 'trade', note: 'trade T2', at: '2026-11-13T12:00:00Z', coins: { gp: 1 }, allocations: [{ owner: 'CHARACTER#2', coins: { gp: -1 } }, { owner: 'CHARACTER#3', coins: { gp: 1 } }] }]
  const trades = [
    { id: 'T1', status: 'accepted', from: 'POOL', to: 'CHARACTER#2', item_ids: ['i1'], coins: {}, created_at: '2026-11-13T09:30:00Z', resolved_at: '2026-11-13T10:00:00Z' },
    { id: 'T2', status: 'accepted', from: 'CHARACTER#2', to: 'CHARACTER#3', item_ids: ['i2'], coins: { gp: 1 }, note: 'for the road', created_at: '2026-11-13T11:30:00Z', resolved_at: '2026-11-13T12:00:00Z' },
    { id: 'T4', status: 'accepted', from: 'CHARACTER#3', to: 'CHARACTER#2', item_ids: [], coins: { cp: 1 }, created_at: '2026-11-13T08:00:00Z' }, // no resolved_at
    { id: 'T3', status: 'declined', from: 'CHARACTER#3', to: 'CHARACTER#2', item_ids: ['i2'], coins: {}, created_at: '2026-11-13T12:30:00Z' },
  ]
  const rows = ledgerRows(ledger, items, chars, trades)
  assert.deepEqual(rows.map((r) => [r.label, r.who, r.items.join(), r.note]), [
    ['Moved', '', 'odd rod', ''], // a GM note on a still-masked item could name it: dropped
    ['Moved', 'to Party pool', 'odd rod', ''],
    ['Moved', '', 'red potion', 'gm says'], // a GM note replaced the owner: say what we know
    ['Moved', 'to Frodo', 'red potion', ''],
    ['Trade', 'Aragorn → Frodo', 'Healing Potion', 'for the road'], // replaces ledger L1
    ['Identified', '', 'Healing Potion', ''],
    ['Given', 'Party pool → Aragorn', 'Dagger', ''],
    ['Trade', 'Frodo → Aragorn', '', ''], // falls back to created_at
  ])
  assert.deepEqual(rows[4].moves.map((m) => [m.name, m.coins.gp]), [['Aragorn', -1], ['Frodo', 1]])
  assert.deepEqual(rows[6].moves, []) // an item-only give moves no coins
  // Before the trade list loads, the ledger's own trade row still shows.
  assert.ok(ledgerRows(ledger, items, chars, null).some((r) => r.id === 'L1'))
})

test('tradesFor: only this campaign\'s trade list', () => {
  assert.deepEqual(tradesFor({ gameID: '1', list: [{ id: 'T1' }] }, '1'), [{ id: 'T1' }])
  assert.equal(tradesFor({ gameID: '1', list: [{ id: 'T1' }] }, '2'), null) // just switched campaigns
  assert.equal(tradesFor(null, '1'), null)
})

test('ledgerRows: newest first, named moves, pool credit for unallocated release/sale, item labels', () => {
  const chars = [{ owner: 'CHARACTER#2', name: 'Aragorn' }]
  const items = [
    { id: 'i1', name: 'Dagger', status: 'sold' },
    { id: 'i2', name: 'a red potion', masked: true, identified: false },
  ]
  const ledger = [
    { id: 'L1', kind: 'release', coins: { gp: 3 }, at: '2026-11-11T10:00:00Z', item_ids: ['i2'] },
    { id: 'L3', kind: 'sale', coins: { gp: 1 }, at: '2026-11-11T12:00:00Z', item_ids: ['i1'], allocations: [{ owner: 'CHARACTER#2', coins: { gp: 1 } }] },
    { id: 'L2', kind: 'split', coins: { sp: 1 }, at: '2026-11-11T11:00:00Z', note: 'too small' },
    { id: 'L4', kind: 'adjust', coins: { gp: -1 }, at: '2026-11-11T13:00:00Z', allocations: [{ owner: 'CHARACTER#9', coins: { gp: -1 } }, { owner: 'POOL', coins: {} }] },
  ]
  const rows = ledgerRows(ledger, items, chars)
  assert.deepEqual(rows.map((r) => r.id), ['L4', 'L3', 'L2', 'L1'])
  assert.deepEqual(rows[0].moves.map((m) => [m.name, m.coins]), [['CHARACTER#9', { gp: -1 }]]) // zero row dropped, unknown owner kept raw
  assert.equal(rows[1].label, 'Sold')
  assert.deepEqual(rows[1].items, ['Dagger']) // sold items still resolve
  assert.deepEqual(rows[1].moves.map((m) => m.name), ['Aragorn'])
  assert.deepEqual(rows[2].moves, []) // a split that moved nothing
  assert.equal(rows[2].note, 'too small')
  assert.deepEqual(rows[3].moves.map((m) => [m.name, m.coins]), [['Party pool', { gp: 3 }]])
  assert.deepEqual(rows[3].items, ['a red potion']) // the masked label, never the identity
  assert.deepEqual(ledgerRows(undefined, [], []), [])
})

test('ledgerRows: orders by parsed time then id, credits an unallocated sale to the pool, keeps unknown kinds, never sorts the input', () => {
  // Go trims trailing zeros, so string order on `at` puts :05Z after :05.5Z; and
  // 00Z has the highest id (its client ULID was minted early) but happened last.
  const ledger = [
    { id: '01A', kind: 'sale', coins: { gp: 2 }, at: '2026-11-11T10:00:05Z' },
    { id: '01B', kind: 'bonus', coins: {}, at: '2026-11-11T10:00:05.5Z' },
    { id: '01C', kind: 'adjust', coins: {}, at: '2026-11-11T10:00:05.25Z', note: '' },
    { id: '00Z', kind: 'adjust', coins: {}, at: '2026-11-11T10:00:09Z' },
    { id: '01D', kind: 'adjust', coins: {}, at: '2026-11-11T10:00:05.5Z' }, // same instant as 01B: id breaks the tie
  ]
  const before = ledger.map((e) => e.id)
  const rows = ledgerRows(ledger, [], []).filter((r) => r.id !== '00Z' && r.id !== '01D')
  assert.deepEqual(ledgerRows(ledger, [], []).map((r) => r.id), ['00Z', '01D', '01B', '01C', '01A'])
  assert.deepEqual(ledger.map((e) => e.id), before)
  assert.deepEqual(rows[2].moves.map((m) => [m.name, m.coins]), [['Party pool', { gp: 2 }]])
  assert.equal(rows[0].label, 'bonus')
  assert.equal(rows[0].note, '')
})

test('formatBalance: mixed signs show as one value, same-sign as stored', () => {
  assert.equal(formatBalance({ gp: 18, sp: -10 }), '17 gp')
  assert.equal(formatBalance({ gp: 11, sp: -10, cp: 3 }), '10 gp 3 cp')
  assert.equal(formatBalance({ gp: -2, sp: 5 }), '-1 gp -5 sp')
  assert.equal(formatBalance({ pp: 1, gp: -5 }), '5 gp')
  assert.equal(formatBalance({ gp: 1, cp: -100 }), '—') // nets to zero
  assert.equal(formatBalance({ pp: 1, gp: 15 }), '1 pp 15 gp') // same sign: untouched
  assert.equal(formatBalance({ sp: -5 }), '-5 sp')
  assert.equal(formatBalance(undefined), '—')
  assert.equal(formatCurrency({ gp: 18, sp: -10 }), '18 gp -10 sp') // ledger rows: as recorded
})

test('balanceText: exact change shows coins as stored, fungible by value', () => {
  assert.equal(balanceText({ gp: 18, sp: -10 }, 'exact'), '18 gp -10 sp')
  assert.equal(balanceText({ gp: 18, sp: -10 }, 'fungible'), '17 gp')
  assert.equal(balanceText({ gp: 18, sp: -10 }, null), '17 gp') // settings not loaded yet
})

test('polledField: a poll updates the field unless the user is mid-edit', () => {
  assert.equal(polledField('', null, '50'), '50') // first load
  assert.equal(polledField('50', '50', '40'), '40') // untouched: take the server's
  assert.equal(polledField('35', '50', '40'), '35') // being edited: keep the typing
})

test('stackItems: identical lots stack with a total; any visible difference splits', () => {
  const d = (id, extra = {}) => ({ id, ref: { game_id: 'dagger' }, name: 'Dagger', qty: 2, owner: '', status: 'held', for_sale: false, history: [id], ...extra })
  const st = stackItems([d('a'), d('b'), d('c', { owner: 'char:1' }), d('e', { masked: true }), d('f', { qty: 1 })])
  assert.deepEqual(st.map((s) => [s.lots.map((l) => l.id).join(''), s.qty]), [['abf', 5], ['c', 2], ['e', 2]])
  assert.equal(stackItems([d('a'), d('b', { ref: { game_id: 'sword' } })]).length, 2)
  assert.deepEqual(stackItems([]), [])
})

// quck.5.5: the entry id decides, else the game_id; refs are never compared as JSON.
test('stackItems: an old and a new copy of a ref stack; two entries sharing a game_id do not', () => {
  const lot = (id, ref) => ({ id, ref, name: 'X', qty: 1 })
  const stacks = (...refs) => stackItems(refs.map((r, i) => lot(String(i), r))).map((s) => s.lots.map((l) => l.id).join(''))
  const old = { game_id: 'g' }
  const a = { entry_id: 'a', game_id: 'g' }
  const b = { entry_id: 'b', game_id: 'g' }
  assert.deepEqual(stacks(old, a), ['01'])
  assert.deepEqual(stacks(a, b), ['0', '1'])
  assert.deepEqual(stacks(old, a, b, a), ['013', '2']) // the old lot joins the first match only
  assert.deepEqual(stacks(a, { entry_id: 'a', game_id: 'corrected' }), ['01'])
  assert.deepEqual(stacks(old, { game_id: 'h' }), ['0', '1'])
  assert.deepEqual(stacks({ ...a, version: '1.3' }, { ...a, version: '1.4' }), ['0', '1'])
  // Inside base and modifications too, but not inside json.
  const made = (e, fx, json = { name: 'X' }) => ({ base: { ...(e && { entry_id: e }), game_id: 'g' }, modifications: [{ ...(fx && { effect_entry_id: fx }), effect_game_id: 'f', grade: 4 }], json })
  assert.deepEqual(stacks(made(), made('a', 'f1')), ['01'])
  assert.deepEqual(stacks(made('a', 'f1'), made('a', 'f2')), ['0', '1'])
  assert.deepEqual(stacks(made('a', 'f1', { game_id: 'p' }), made('a', 'f1', { game_id: 'q' })), ['0', '1'])
  // Keys are React keys and the offer form's counts, so they must differ.
  assert.equal(new Set(stackItems([lot('0', a), lot('1', b)]).map((s) => s.key)).size, 2)
  // A new copy joining an old lot's row keeps its key, so a typed count survives the poll.
  assert.equal(stackItems([lot('0', old), lot('1', a)])[0].key, stackItems([lot('0', old)])[0].key)
  // An entry id alone doesn't match a place with no ids.
  assert.deepEqual(stacks({ entry_id: 'a' }, {}), ['0', '1'])
  assert.deepEqual(stacks({}, { entry_id: 'a' }), ['0', '1'])
  assert.deepEqual(stacks({ entry_id: 'a' }, { entry_id: 'a' }), ['01'])
})

test('names and row facts are looked up by entry id first', () => {
  const it = { name: '', ref: { entry_id: 'e', game_id: 'g' } }
  assert.deepEqual(nameLookups([it], true), ['e'])
  assert.equal(withNames([it], { e: 'Rope', g: 'Wrong' })[0].name, 'Rope')
  assert.deepEqual(rowFacts(it, true, { e: { level: 3 }, g: { level: 9 } }), ['Lvl 3'])
})

test('a release keeps both ids, and swapping to an entry that shares the game_id is stale', () => {
  const { body } = releaseBody({ lines: [cat({ ref: { entry_id: 'a', game_id: 'g' } })], coins: noCoins }, 'U')
  assert.deepEqual(body.items[0].ref, { entry_id: 'a', game_id: 'g' })
  const res = (ref) => ({ ledger: {}, items: [{ ...body.items[0], ref }] })
  assert.equal(isStaleRelease(body, res({ entry_id: 'a', game_id: 'g' })), false)
  assert.equal(isStaleRelease(body, res({ entry_id: 'b', game_id: 'g' })), true)
})

test('rowFacts: variant level and price, else base; custom value; nothing hidden', () => {
  const entry = { stat_block: { level: 4, price: null, variants: [{ name: 'Striking (Greater)', level: 12, price: { text: '1,065 gp' } }] } }
  const it = { ref: { game_id: 'S' }, variant: 'Striking (Greater)' }
  assert.deepEqual(rowFacts(it, false, { S: entry }), ['Lvl 12', '1,065 gp'])
  assert.deepEqual(rowFacts({ ref: { game_id: 'S' } }, false, { S: entry }), ['Lvl 4'])
  assert.deepEqual(rowFacts(it, false, {}), []) // still loading
  assert.deepEqual(rowFacts(it, false, { S: entry }, true), ['Lvl 12', '1,065 gp each'])
  const noPrice = { stat_block: { level: 2, price: { text: '35 gp' }, variants: [{ name: 'V', level: 4 }] } }
  assert.deepEqual(rowFacts({ ref: { game_id: 'S' }, variant: 'V' }, false, { S: noPrice }), ['Lvl 4']) // not the base's 35 gp
  assert.deepEqual(rowFacts({ ref: { game_id: 'S', price_cp: 0 } }, false, { S: noPrice }), ['Lvl 2'])
  assert.deepEqual(rowFacts({ ref: { json: { name: 'Gem', value_cp: 1250 } } }, false, {}), ['12 gp 5 sp'])
  assert.deepEqual(rowFacts({ ...it, masked: true, identified: false }, false, { S: entry }), [])
})

test('rosterRows: pool, characters and stray owners with item counts (okpe)', () => {
  const chars = [{ owner: 'CHARACTER#1', name: 'Aragorn' }]
  const items = [
    { id: 'a', owner: 'POOL', qty: 3 },
    { id: 'b' }, // no owner: the pool
    { id: 'c', owner: 'CHARACTER#1' },
    { id: 'd', owner: 'CHARACTER#1', status: 'sold' },
    { id: 'e', owner: 'CHARACTER#9' },
  ]
  const rows = rosterRows({ POOL: { gp: 2 } }, chars, items)
  assert.deepEqual(rows.map((r) => [r.owner, r.name, r.count]), [
    ['POOL', 'Party pool', 4],
    ['CHARACTER#1', 'Aragorn', 1],
    ['CHARACTER#9', 'CHARACTER#9', 1],
  ])
  assert.equal(rosterRows({}, chars, items, true)[1].count, 2)
})

test('totalCoins adds every row per denomination', () => {
  assert.deepEqual(totalCoins([{ coins: { gp: 2, sp: 1 } }, { coins: { gp: 1, cp: 4 } }, { coins: undefined }]), { gp: 3, sp: 1, cp: 4 })
})

test('initials and avatar colour', () => {
  assert.equal(initials('Dungeon Master'), 'DM')
  assert.equal(initials('frodo'), 'FR')
  assert.equal(initials(''), '?')
  assert.equal(avatarHue('Frodo'), avatarHue('Frodo'))
  assert.ok(avatarHue('Frodo') >= 0 && avatarHue('Frodo') < 6)
})

test('matchesQuery matches the shown label, any case', () => {
  assert.equal(matchesQuery({ name: 'Healing Potion (Minor)' }, '  potion '), true)
  assert.equal(matchesQuery({ name: 'Dagger' }, 'potion'), false)
  assert.equal(matchesQuery({ name: 'Dagger' }, ''), true)
  assert.equal(matchesQuery({ mask_label: 'a sword' }, 'sword'), true)
})

test('a pack price is for the pack; qty is single pieces (unq1f)', () => {
  const ammo = (value, currency, pack) => ({ stat_block: { level: 0, price: { value, currency, text: `${value} ${currency}`, modifiers: [{ name: `price for ${pack}` }] } } })
  const entries = { A: ammo(1, 'sp', 10), B: ammo(1, 'cp', 10), M: ammo(1, 'sp', '5 bolts') }
  const it = (game_id, qty, fields) => ({ ref: { game_id }, qty, sale_percent: 100, ...fields })
  assert.deepEqual(rowFacts(it('A', 20), true, entries, true), ['Lvl 0', '1 sp for 10'])
  assert.deepEqual(rowFacts(it('A', 1), true, entries), ['Lvl 0', '1 sp for 10'])
  assert.deepEqual(rowFacts(it('M', 2), true, entries, true), ['Lvl 0', '1 sp each']) // one magazine
  assert.deepEqual(rowFacts(it('A', 2, { value_cp: 3 }), true, entries, true), ['Lvl 0', '3 cp each'])
  assert.deepEqual(rowFacts({ ...it('A', 2), ref: { game_id: 'A', price_cp: 400 } }, true, entries, true), ['Lvl 0', '4 gp each'])
  const offer = (id, qty, sale_percent = 100) => saleOfferCp(it(id, qty, { sale_percent }), itemPriceCp(entries[id]))
  assert.equal(offer('A', 10), 10) // 1 sp, not 1 gp
  assert.equal(offer('A', 20, 50), 10)
  assert.equal(offer('B', 30), 3)
  assert.equal(offer('B', 19), 1) // floored once, on the total
  assert.equal(offer('B', 9), 0)
  assert.equal(saleOfferCp({ qty: 5, sale_percent: 60 }, 1 / 3), 1) // 0.9999999999999999
})

test('a picked pack starts at a full pack unless the GM set a qty (unq1f)', () => {
  const arrows = { stat_block: { price: { value: 1, currency: 'sp', modifiers: [{ name: 'price for 10' }] } } }
  const add = (l, e = arrows) => patchLine([{ ...l, id: 'a' }], 'a', entryFields(e))[0]
  const filled = add(cat({ variants: null }))
  assert.equal(releaseBody({ lines: [filled], coins: noCoins }, 'U').body.items[0].qty, 10)
  assert.equal(add(cat({ qty: '3', typed: true })).qty, '3')
  assert.equal(add(cat({ qty: '1', typed: true })).qty, '1') // one arrow, on purpose
  assert.equal('typed' in releaseBody({ lines: [cat({ typed: true })], coins: noCoins }, 'U').body.items[0], false)
  assert.equal(add(cat(), { stat_block: {} }).qty, '1')
  assert.equal(noItem(filled).qty, '1')
  const own = { ...filled, typed: true }
  assert.equal({ ...own, ...noItem(own) }.qty, '10') // the GM's own 10
  // Added before the lookup is back, it would be a single arrow, or no version.
  assert.match(releaseBody({ lines: [cat({ variants: null })], coins: noCoins }, 'U').error, /still looking it up/)
  assert.equal(releaseBody({ lines: [cat({ variants: [] })], coins: noCoins }, 'U').body.items[0].qty, 1) // the lookup failed
})

test('a realized value_cp beats every other price, and 0 counts (5nf0)', () => {
  const entries = { S: { stat_block: { level: 3, price: { text: '60 gp' } } } }
  const cat = { ref: { game_id: 'S', price_cp: 6000 }, qty: 2, sale_percent: 50 }
  assert.deepEqual(rowFacts({ ...cat, value_cp: 2050 }, true, entries, true), ['Lvl 3', '20 gp 5 sp each'])
  assert.deepEqual(rowFacts({ ...cat, value_cp: 0 }, true, entries), ['Lvl 3', '0 gp'])
  assert.deepEqual(rowFacts({ ref: { json: { name: 'Hide', value_cp: 900 } }, value_cp: 400 }, true, {}), ['4 gp'])
  assert.equal(saleOfferCp({ ...cat, value_cp: 2000 }, 6000), 2000) // 2 × 20 gp × 50%
  assert.equal(saleOfferCp({ ...cat, value_cp: 0 }, 6000), 0)
  assert.equal(saleOfferCp(cat, 1), 6000) // no realized value: the normal price
  const stacks = stackItems([{ id: 'a', ...cat, value_cp: 0 }, { id: 'b', ...cat }, { id: 'c', ...cat, value_cp: 0 }])
  assert.deepEqual(stacks.map((s) => s.lots.map((l) => l.id).join('')), ['ac', 'b'])
})
