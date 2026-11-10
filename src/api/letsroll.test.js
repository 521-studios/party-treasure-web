import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fetchGames, fetchMembers, letsRollHeaders, LetsRollError } from './letsroll.js'

function fakeFetch(res) {
  const impl = async (url, opts) => {
    impl.calls.push({ url, opts })
    return res
  }
  impl.calls = []
  return impl
}
const ok = (body) => ({ ok: true, status: 200, text: async () => JSON.stringify(body) })
const tokenProvider = async () => 'tok'

test('letsRollHeaders sends a normal Bearer (cross-origin, not behind OAC)', () => {
  assert.deepEqual(letsRollHeaders('tok'), { Authorization: 'Bearer tok' })
  assert.deepEqual(letsRollHeaders(null), {})
})

test('fetchGames GETs /api/v1/games with the bearer and parses JSON', async () => {
  const fetchImpl = fakeFetch(ok([{ id: 1, am_gm: true }]))
  assert.deepEqual(await fetchGames({ tokenProvider, fetchImpl }), [{ id: 1, am_gm: true }])
  assert.match(fetchImpl.calls[0].url, /\/api\/v1\/games$/)
  assert.equal(fetchImpl.calls[0].opts.headers.Authorization, 'Bearer tok')
  assert.equal(fetchImpl.calls[0].opts.headers['X-Access-Token'], undefined)
})

test('fetchMembers GETs the game roster, encoding the id', async () => {
  const roster = [{ user_id: 7, character_id: 11, character_name: 'Valeros' }]
  const fetchImpl = fakeFetch(ok(roster))
  assert.deepEqual(await fetchMembers('12/3', { tokenProvider, fetchImpl }), roster)
  assert.match(fetchImpl.calls[0].url, /\/api\/v1\/games\/12%2F3\/members$/)
})

test('a non-ok response throws LetsRollError carrying status and parsed body', async () => {
  const fetchImpl = fakeFetch({ ok: false, status: 404, text: async () => '{"error":"not found"}' })
  await assert.rejects(fetchMembers('9', { tokenProvider, fetchImpl }), (e) => {
    assert.ok(e instanceof LetsRollError)
    assert.equal(e.status, 404)
    assert.deepEqual(e.body, { error: 'not found' })
    return true
  })
})
