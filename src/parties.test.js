import { test } from 'node:test'
import assert from 'node:assert/strict'
import { takeJoin, inviteURL, mergeParties, stubCharacters, characterStatus } from './parties.js'
import { groupItems } from './treasure.js'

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
