import { test } from 'node:test'
import assert from 'node:assert/strict'
import { party } from './party.js'

test('updateItem PATCHes only the given fields to the item path', async () => {
  const calls = []
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts })
    return { ok: true, status: 200, text: async () => '{"id":"i1","identified":true}' }
  }
  const out = await party.updateItem('g1', 'i1', { identified: true }, { tokenProvider: async () => 't', fetchImpl })
  assert.deepEqual(out, { id: 'i1', identified: true })
  assert.match(calls[0].url, /\/api\/party\/parties\/g1\/items\/i1$/)
  assert.equal(calls[0].opts.method, 'PATCH')
  assert.equal(calls[0].opts.body, '{"identified":true}')
  assert.ok(calls[0].opts.headers['x-amz-content-sha256'])
})

test('sellItem POSTs the sale body to the item sell path', async () => {
  const calls = []
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts })
    return { ok: true, status: 201, text: async () => '{"item":{"id":"i1","status":"sold"},"ledger":{"id":"U1"}}' }
  }
  const body = { client_ulid: 'U1', coins: { gp: 5 } }
  const out = await party.sellItem('g1', 'i1', body, { tokenProvider: async () => 't', fetchImpl })
  assert.equal(out.item.status, 'sold')
  assert.match(calls[0].url, /\/api\/party\/parties\/g1\/items\/i1\/sell$/)
  assert.equal(calls[0].opts.method, 'POST')
  assert.equal(calls[0].opts.body, JSON.stringify(body))
})

test('createLedger POSTs the move to the ledger path', async () => {
  const calls = []
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts })
    return { ok: true, status: 201, text: async () => '{"id":"U1","kind":"split"}' }
  }
  const body = { kind: 'split', client_ulid: 'U1', coins: { gp: 4 }, among: ['CHARACTER#1'] }
  const out = await party.createLedger('g1', body, { tokenProvider: async () => 't', fetchImpl })
  assert.equal(out.id, 'U1')
  assert.match(calls[0].url, /\/api\/party\/parties\/g1\/ledger$/)
  assert.equal(calls[0].opts.method, 'POST')
  assert.equal(calls[0].opts.body, JSON.stringify(body))
})

test('trade calls hit the trade paths with the right methods', async () => {
  const calls = []
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts })
    return { ok: true, status: 200, text: async () => '{"id":"T1"}' }
  }
  const opts = { tokenProvider: async () => 't', fetchImpl }
  await party.listTrades('g1', opts)
  await party.offerTrade('g1', { from: 'POOL', to: 'CHARACTER#1', coins: { gp: 1 }, client_ulid: 'U' }, opts)
  await party.resolveTrade('g1', 'T1', 'accept', opts)
  assert.deepEqual(
    calls.map((c) => [c.opts.method, c.url.replace(/^.*\/api\/party/, '')]),
    [
      ['GET', '/parties/g1/trades'],
      ['POST', '/parties/g1/trades'],
      ['POST', '/parties/g1/trades/T1/accept'],
    ],
  )
  assert.ok(calls[1].opts.headers['x-amz-content-sha256'])
})

test('release and settings calls hit their paths with the right methods', async () => {
  const calls = []
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts })
    return { ok: true, status: 200, text: async () => '{}' }
  }
  const opts = { tokenProvider: async () => 't', fetchImpl }
  const release = { client_ulid: 'U', items: [], coins: { gp: 1 } }
  await party.createRelease('g1', release, opts)
  await party.getSettings('g1', opts)
  await party.updateSettings('g1', { sale_proceeds: 'pool' }, opts)
  assert.deepEqual(
    calls.map((c) => [c.opts.method, c.url.replace(/^.*\/api\/party/, ''), c.opts.body]),
    [
      ['POST', '/parties/g1/releases', JSON.stringify(release)],
      ['GET', '/parties/g1/settings', undefined],
      ['PATCH', '/parties/g1/settings', '{"sale_proceeds":"pool"}'],
    ],
  )
  assert.ok(calls[2].opts.headers['x-amz-content-sha256'])
})

test('the invite token travels in the body, never the URL', async () => {
  const calls = []
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts })
    return { ok: true, status: 200, text: async () => '{}' }
  }
  const o = { tokenProvider: async () => 't', fetchImpl }
  await party.lookupInvite('SECRET', o)
  await party.claimInvite({ token: 'SECRET', character_id: 'c1' }, o)
  assert.deepEqual(calls.map((c) => [c.opts.method, c.url.replace(/^.*\/api\/party/, '')]), [['POST', '/invites/lookup'], ['POST', '/invites/claim']])
  for (const c of calls) {
    assert.doesNotMatch(c.url, /SECRET/)
    assert.match(c.opts.body, /"token":"SECRET"/)
  }
})

test('each party, roster and invite call hits its method and path', async () => {
  const calls = []
  const fetchImpl = async (url, opts) => {
    calls.push([opts.method, url.replace(/^.*\/api\/party/, ''), opts.body ?? null])
    return { ok: true, status: 200, text: async () => '{}' }
  }
  const o = { tokenProvider: async () => 't', fetchImpl }
  await party.listParties(o)
  await party.listGames(o)
  await party.getMembers('7', o)
  await party.createParty({ name: 'P', client_ulid: 'u' }, o)
  await party.getCharacters('g1', o)
  await party.addCharacter('g1', { name: 'C', client_ulid: 'c', npc: true }, o)
  await party.updateCharacter('g1', 'a/b', { npc: false }, o)
  await party.unclaim('g1', 'a/b', o)
  await party.getInvite('g1', o)
  await party.makeInvite('g1', o)
  await party.revokeInvite('g1', o)
  await party.getAdoption('g1', '7&x', o)
  await party.adopt('g1', { game_id: '7', map: { a: '2' } }, o)
  await party.createGame('g1', o)
  await party.getParty('g1', o)
  assert.deepEqual(calls, [
    ['GET', '/parties', null],
    ['GET', '/games', null],
    ['GET', '/parties/7/members', null],
    ['POST', '/parties', '{"name":"P","client_ulid":"u"}'],
    ['GET', '/parties/g1/characters', null],
    ['POST', '/parties/g1/characters', '{"name":"C","client_ulid":"c","npc":true}'],
    ['PATCH', '/parties/g1/characters/a%2Fb', '{"npc":false}'],
    ['POST', '/parties/g1/characters/a%2Fb/unclaim', null],
    ['GET', '/parties/g1/invite', null],
    ['PUT', '/parties/g1/invite', '{}'],
    ['DELETE', '/parties/g1/invite', null],
    ['GET', '/parties/g1/adoption?game_id=7%26x', null],
    ['POST', '/parties/g1/adopt', '{"game_id":"7","map":{"a":"2"}}'],
    ['POST', '/parties/g1/lets-roll-game', null],
    ['GET', '/parties/g1', null],
  ])
})

test('delete, restore and the deleted list hit their paths (5c66)', async () => {
  const calls = []
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts })
    return url.endsWith('/S1')
      ? { ok: true, status: 204, text: async () => '' }
      : { ok: true, status: 200, text: async () => (url.includes('deleted') ? '[]' : '{"id":"S1"}') }
  }
  const o = { tokenProvider: async () => 't', fetchImpl }
  assert.equal(await party.deleteParty('S1', o), null)
  assert.deepEqual(await party.listDeletedParties(o), [])
  assert.deepEqual(await party.restoreParty('S1', o), { id: 'S1' })
  assert.deepEqual(
    calls.map((c) => `${c.opts.method} ${c.url.replace(/^.*\/api\/party/, '')}`),
    ['DELETE /parties/S1', 'GET /parties?deleted=true', 'POST /parties/S1/restore'],
  )
})

test('askAccess POSTs to /access with no body (04mpl.8)', async () => {
  const calls = []
  const fetchImpl = async (url, opts) => {
    calls.push([opts.method, url, opts.body])
    return { ok: true, status: 200, text: async () => '{"access":"no"}' }
  }
  assert.deepEqual(await party.askAccess({ tokenProvider: async () => 't', fetchImpl }), { access: 'no' })
  assert.deepEqual(calls, [['POST', '/api/party/access', undefined]])
})
