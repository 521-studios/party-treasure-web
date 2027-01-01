import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AT_ONCE, pfsrd2 } from './pfsrd2.js'

test('entry GETs the index row, keeping the raw colon in the game id', async () => {
  const calls = []
  const fetchImpl = async (url, opts) => {
    calls.push({ url, opts })
    return { ok: true, status: 200, text: async () => '{"entry":{"name":"Rope"}}' }
  }
  const out = await pfsrd2.entry('Equipment:12 x', { tokenProvider: async () => 't', fetchImpl })
  assert.equal(out.entry.name, 'Rope')
  assert.equal(calls[0].opts.method, 'GET')
  assert.match(calls[0].url, /\/api\/pfsrd2\/entries\/Equipment:12%20x$/)
})

test('a game_id shared by two kinds of record loads the item; two items sharing one is refused (nchoz)', async () => {
  const shared = {
    barding: [{ entry_id: 'trait-1', type: 'traits' }, { entry_id: 'item-1', type: 'equipment' }],
    cane: [{ entry_id: 'item-2', type: 'equipment' }, { entry_id: 'item-3', type: 'weapons' }],
    spell: [{ entry_id: 's-1', type: 'spells' }, { entry_id: 'f-1', type: 'feats' }],
  }
  let calls = []
  const fetchImpl = async (url) => {
    calls.push(url)
    const candidates = shared[url.split('/')[4]]
    const body = candidates ? { error: 'several entries share this id', candidates } : { url }
    return { ok: !candidates, status: candidates ? 409 : 200, text: async () => JSON.stringify(body) }
  }
  const opts = { tokenProvider: async () => 't', fetchImpl }
  assert.equal((await pfsrd2.entryFull('barding', opts)).url, '/api/pfsrd2/entries/item-1/full')
  assert.equal((await pfsrd2.entry('barding', opts)).url, '/api/pfsrd2/entries/item-1')
  for (const id of ['cane', 'spell']) {
    calls = []
    await assert.rejects(pfsrd2.entryFull(id, opts), { status: 409 })
    assert.equal(calls.length, 1, 'nothing guessed')
  }
})

test('entry lookups go AT_ONCE at a time, one someone waits for goes next, and failures free their place (fldru)', async () => {
  const sent = []
  let inFlight = 0
  let most = 0
  const fetchImpl = async (url) => {
    const n = sent.push(url.split('/')[4])
    most = Math.max(most, ++inFlight)
    await new Promise((r) => setTimeout(r, 1))
    inFlight--
    if (n % 3 === 0) throw new Error('offline')
    return { ok: true, status: 200, text: async () => '{}' }
  }
  const opts = { tokenProvider: async () => 't', fetchImpl }
  const asked = Array.from({ length: 50 }, (_, i) => (i % 2 ? pfsrd2.entry : pfsrd2.entryFull)(`i${i}`, opts))
  asked.push(pfsrd2.entryFull('opened', { ...opts, first: true }))
  const done = await Promise.allSettled(asked)
  assert.equal(most, AT_ONCE)
  assert.equal(sent[AT_ONCE], 'opened')
  assert.equal(sent.length, 51)
  assert.equal(done.filter((d) => d.status === 'rejected').length, 17)
  most = 0
  await Promise.allSettled(Array.from({ length: 40 }, (_, i) => pfsrd2.entry(`j${i}`, opts)))
  assert.equal(most, AT_ONCE, 'every place was given back')
})

test('lookups that never answer give up their places after 10 s, once each (fldru)', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const settle = () => new Promise((r) => setImmediate(r))
  const hung = []
  const opts = { tokenProvider: async () => 't', fetchImpl: () => new Promise((_, no) => hung.push(no)) }
  const stuck = Promise.allSettled(Array.from({ length: AT_ONCE * 2 }, (_, i) => pfsrd2.entry(`h${i}`, opts)))
  await settle()
  t.mock.timers.tick(9999)
  await settle()
  assert.equal(hung.length, AT_ONCE)
  t.mock.timers.tick(1)
  await settle()
  assert.equal(hung.length, AT_ONCE * 2, 'the next ones went')
  hung.forEach((no) => no(new Error('offline'))) // the slow ones end too, and free nothing twice
  await stuck
  hung.length = 0
  const after = Promise.allSettled(Array.from({ length: AT_ONCE + 5 }, (_, i) => pfsrd2.entry(`k${i}`, opts)))
  await settle()
  assert.equal(hung.length, AT_ONCE)
  hung.forEach((no) => no(new Error('offline')))
  await settle()
  hung.forEach((no) => no(new Error('offline')))
  await after
})
