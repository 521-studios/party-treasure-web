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
