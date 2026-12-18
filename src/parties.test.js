import { test } from 'node:test'
import assert from 'node:assert/strict'
import { takeJoin, inviteURL, mergeParties, stubCharacters, characterStatus, loadParties, keepOpened, adoptedRows, defaultMap, mapProblem, gameRoster, notAdopted, linkError, afterLink, players, waitingWarning, createdGame, capitalised, unfinishedLink, finishError, deleteWarning, erasedOn } from './parties.js'
import { groupItems, ledgerRows } from './treasure.js'

const TOKEN = 'a'.repeat(21) + '-_' + 'B'.repeat(20)

test('an invite link round-trips through the fragment, leaving other hash params', () => {
  const url = new URL(inviteURL('https://pt.example', TOKEN))
  assert.equal(url.pathname, '/')
  assert.equal(url.search, '')
  assert.deepEqual(takeJoin(url.hash), { token: TOKEN, rest: '' })
  assert.deepEqual(takeJoin(`#x=1&join=${TOKEN}`), { token: TOKEN, rest: '#x=1' })
  assert.deepEqual(takeJoin(''), { token: null, rest: '' })
  assert.deepEqual(takeJoin('#impersonation_ticket=t'), { token: null, rest: '#impersonation_ticket=t' })
})

test('mergeParties lists games then stubs, ids as strings, linked parties only once', () => {
  const out = mergeParties([{ id: 7, name: 'LR', am_gm: true }], [{ id: '01ABC', name: 'Stub', am_gm: false }, { id: '01DEF', name: 'Linked', lets_roll_game_id: '7' }])
  assert.deepEqual(out, [
    { id: '7', name: 'LR', am_gm: true, stub: false },
    { id: '01ABC', name: 'Stub', am_gm: false, stub: true },
  ])
  assert.deepEqual(mergeParties(null, null), [])
})

test("a stub's own characters are My items through the API's mine flag", () => {
  const chars = stubCharacters([
    { id: 'c1', owner: 'CHARACTER#c1', name: 'Mine', mine: true, claimed: true, npc: false },
    { id: 'c2', owner: 'CHARACTER#c2', name: 'NPC', mine: false, claimed: false, npc: true },
  ])
  const g = groupItems([{ id: 'i1', owner: 'CHARACTER#c1' }, { id: 'i2', owner: 'CHARACTER#c2' }, { id: 'i3', owner: 'POOL' }], chars, 'someone')
  assert.deepEqual([g.mine.map((i) => i.id), g.others.map((i) => i.id), g.pool.map((i) => i.id)], [['i1'], ['i2'], ['i3']])
  assert.deepEqual(chars.map(characterStatus), ['you', 'NPC'])
  assert.equal(characterStatus({ claimed: true }), 'claimed')
  assert.equal(characterStatus({}), 'unclaimed')
})

test('loadParties lists one source when the other fails or answers garbage, and never rejects', async () => {
  const msg = (e) => e.message
  const games = async () => [{ id: 1, name: 'LR' }]
  const stubs = async () => [{ id: '01S', name: 'S' }]
  const boom = async () => {
    throw new Error('down')
  }
  assert.deepEqual((await loadParties(games, stubs, msg)).list.map((p) => p.id), ['1', '01S'])
  const a = await loadParties(boom, stubs, msg)
  assert.deepEqual([a.list.map((p) => p.id), a.errors], [['01S'], ['Let’s Roll campaigns (down)']])
  const b = await loadParties(games, async () => null, msg)
  assert.deepEqual(b.list.map((p) => p.id), ['1'])
  assert.match(b.errors[0], /^parties \(empty or malformed/)
  assert.deepEqual((await loadParties(async () => [null, { name: 'no id' }, { id: 2 }], stubs, msg)).list.map((p) => p.id), ['2', '01S'])
})

test('keepOpened keeps a party opened before the list arrived, without duplicating one it has', () => {
  const list = [{ id: '1' }, { id: '01S' }]
  assert.deepEqual(keepOpened(list, null), list)
  assert.deepEqual(keepOpened(list, [{ id: '01S' }, { id: '01NEW' }]).map((p) => p.id), ['1', '01S', '01NEW'])
})

test('an adopted party keeps its NPCs as owners and its linked characters only as names', () => {
  const { npcs, former } = adoptedRows([
    { id: 'hero', owner: 'CHARACTER#hero', name: 'Hero', linked_to: '106', npc: true },
    { id: 'hn', owner: 'CHARACTER#hn', name: 'Hench', npc: true },
    { id: 'val', owner: 'CHARACTER#val', name: 'Valeros', npc: true },
  ])
  assert.deepEqual(npcs.map((c) => c.id), ['hn', 'val'])
  assert.deepEqual(former.map((c) => [c.owner, c.name]), [['CHARACTER#hero', 'Hero']])
  assert.deepEqual(adoptedRows(null), { npcs: [], former: [] })
})

test('the link map starts from the suggestions; one Let’s Roll character takes one at most', () => {
  assert.deepEqual(defaultMap({ characters: [{ id: 'a', suggested: '2' }, { id: 'b' }] }), { a: '2', b: '' })
  assert.deepEqual(defaultMap(null), {})
  const lr = [{ id: '2', name: 'Seelah' }]
  assert.equal(mapProblem({ a: '2', b: '', c: '' }, lr), null)
  assert.equal(mapProblem({ a: '2', b: '2' }, lr), 'Seelah is picked twice')
  assert.equal(mapProblem({ a: '9', b: '9' }, lr), '9 is picked twice')
})

test('history names a relink by the old and new characters', () => {
  const chars = [{ owner: 'CHARACTER#106', name: 'Seelah' }, { owner: 'CHARACTER#hero', name: 'Hero' }]
  const items = [{ id: 'i1', name: 'Sword', history: [{ at: '2026-12-17T10:00:00Z', kind: 'relinked', note: 'CHARACTER#hero → CHARACTER#106' }] }]
  const ledger = [{ id: 'L', at: '2026-12-17T10:00:00Z', kind: 'relink', allocations: [{ owner: 'CHARACTER#hero', coins: { gp: -5 } }, { owner: 'CHARACTER#106', coins: { gp: 5 } }] }]
  const rows = ledgerRows(ledger, items, chars, [])
  const item = rows.find((r) => r.id === 'i1:0'), coins = rows.find((r) => r.id === 'L')
  assert.equal(item.label, 'Linked')
  assert.equal(item.who, 'Hero → Seelah')
  assert.deepEqual(item.items, ['Sword'])
  assert.equal(coins.label, 'Linked to Let’s Roll')
  assert.deepEqual(coins.moves.map((m) => m.name), ['Hero', 'Seelah'])
})

test('a game’s roster adds an adopted party’s NPCs; a never-adopted game (409) adds nothing', async () => {
  const members = [{ owner: 'CHARACTER#1', name: 'Seelah' }]
  const own = [{ id: 'hn', owner: 'CHARACTER#hn', name: 'Hench', npc: true }, { id: 'hero', owner: 'CHARACTER#hero', name: 'Hero', linked_to: '1' }]
  const { cs, old } = gameRoster(members, own)
  assert.deepEqual(cs.map((c) => c.name), ['Seelah', 'Hench'])
  assert.deepEqual(old.map((c) => c.name), ['Hero'])
  assert.deepEqual(gameRoster(members, null), { cs: members, old: [] })
  assert.equal(notAdopted({ status: 409 }), null)
  await assert.rejects(notAdopted({ status: 500 }), (e) => e.status === 500)
})

test('a failed link names open trades; only a server or network failure gets the retry hint', () => {
  assert.equal(linkError({ status: 409, body: { open_trades: ['T1'] } }, 'x'), 'Finish the open trade first (accept, decline or cancel).')
  assert.equal(linkError({ status: 409, body: { open_trades: ['T1', 'T2'] } }, 'x'), 'Finish the 2 open trades first (accept, decline or cancel).')
  assert.equal(linkError({ status: 500 }, 'could not move everything'), 'could not move everything. Click Link again to finish.')
  assert.equal(linkError(new TypeError('Failed to fetch'), 'Failed to fetch.'), 'Failed to fetch. Click Link again to finish.')
  assert.equal(linkError({ status: 409, body: {} }, 'that game already has a Party Treasure party'), 'that game already has a Party Treasure party')
  assert.equal(linkError({ status: 400 }, 'bad map'), 'bad map')
  assert.equal(linkError({ status: 403 }, 'not GM'), 'not GM')
  assert.equal(linkError({ status: 502 }, 'could not reach Let’s Roll', 'Create game'), 'could not reach Let’s Roll. Click Create game again to finish.')
  assert.equal(linkError(new TypeError('Failed to fetch'), 'Failed to fetch.', 'Create game'), 'Failed to fetch. Click Create game again to finish.')
})

test('players are the characters someone else claimed', () => {
  const chars = [{ name: 'Mine', claimed: true, mine: true }, { name: 'Val', claimed: true }, { name: 'Open' }, { name: 'Hench', npc: true }]
  assert.deepEqual(players(chars), ['Val'])
})

test('the Create game warning names one player, or lists several, or is empty', () => {
  assert.equal(waitingWarning(['Val']), 'Val’s player won’t see this party until they open the game in Let’s Roll and click Join game.')
  assert.equal(waitingWarning(['Val', 'Kyra']), 'The players of Val, Kyra won’t see this party until they open the game in Let’s Roll and click Join game.')
  assert.equal(waitingWarning([]), '')
})

test('a Create game answer opens its Let’s Roll game, and one without a game is an error', () => {
  assert.deepEqual(createdGame({ id: 'S1', name: 'Crew', am_gm: true, lets_roll_game_id: '71' }), { id: '71', name: 'Crew', am_gm: true })
  assert.throws(() => createdGame({ id: 'S1', name: 'Crew' }), /no Let’s Roll game/)
  assert.equal(capitalised('could not reach'), 'Could not reach')
  assert.equal(capitalised(''), '')
})

test('after linking, the stub leaves the list and the game is there once', () => {
  const list = [{ id: 'S1', stub: true }, { id: '2', name: 'G', stub: false }]
  assert.deepEqual(afterLink(list, 'S1', { id: 2, name: 'G', am_gm: true }), [{ id: '2', name: 'G', stub: false }])
  assert.deepEqual(afterLink([{ id: 'S1', stub: true }], 'S1', { id: 2, name: 'G', am_gm: true }), [{ id: '2', name: 'G', am_gm: true, stub: false }])
})

test('a relinked event without an arrow names nobody', () => {
  const rows = ledgerRows([], [{ id: 'i', name: 'Sword', history: [{ at: '2026-12-17T10:00:00Z', kind: 'relinked', note: 'odd' }] }], [], [])
  assert.equal(rows[0].label, 'Linked')
  assert.equal(rows[0].who, '')
})

test('an unfinished link names its game; anything else is null', () => {
  assert.equal(unfinishedLink({ relinking: true, lets_roll_game_id: '74' }), '74')
  assert.equal(unfinishedLink({ lets_roll_game_id: '74' }), null)
  assert.equal(unfinishedLink({ relinking: true }), null)
  assert.equal(unfinishedLink(null), null)
})

test('Finish linking errors: a race asks for another click; others read like Link’s', () => {
  assert.equal(finishError({ status: 409 }, 'the party changed while linking; retry to finish'), 'The party changed while linking. Click Finish linking again.')
  assert.equal(finishError({ status: 502 }, 'could not reach Let’s Roll'), 'Could not reach Let’s Roll. Click Finish linking again to finish.')
  assert.equal(finishError({ status: 403 }, 'only the GM can link'), 'Only the GM can link')
})

test('the delete warning names the players who lose the party, or is empty (5c66)', () => {
  assert.equal(deleteWarning([]), '')
  assert.equal(deleteWarning(['Pip']), 'Pip’s player loses this party and what they hold in it until you restore it.')
  assert.match(deleteWarning(['Pip', 'Ezren']), /^The players of Pip, Ezren lose this party/)
})

test('a deleted party says the day it is erased', () => {
  assert.equal(erasedOn('2027-01-17T03:41:27Z', 'en-GB'), 'erased on 17 January 2027')
})
