import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pfsrd2 } from './pfsrd2.js'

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
