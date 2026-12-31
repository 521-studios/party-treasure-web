import { test } from 'node:test'
import assert from 'node:assert/strict'
import { claims, ticketFrom, createImpersonation } from './impersonation.js'

const jwt = (payload) => `h.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.s`

const GM = { access_token: 'GM', profile: { sub: '1' } }
const OTHER = { access_token: 'OTHER', profile: { sub: '2' } }

function memStorage() {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }
}

function setup(responses) {
  const calls = []
  const storage = memStorage()
  let t = 1_000_000
  const imp = createImpersonation({
    storage,
    clientId: 'party-treasure-web',
    tokenEndpoint: async () => 'https://auth/oauth/token',
    now: () => t,
    fetchImpl: async (url, init) => {
      calls.push(Object.fromEntries(init.body))
      const [status, body] = responses.shift()
      return { ok: status === 200, status, json: async () => body }
    },
  })
  return { imp, storage, calls, advance: (ms) => (t += ms) }
}

test('claims and ticketFrom', () => {
  assert.deepEqual(claims(jwt({ sub: '7', act: { sub: '1' } })), { sub: '7', act: { sub: '1' } })
  assert.equal(claims('nope'), null)
  assert.equal(ticketFrom('#impersonation_ticket=abc&x=1'), 'abc')
  assert.equal(ticketFrom(''), null)
})

test('take strips only the ticket from the hash', () => {
  const { imp } = setup([])
  assert.equal(imp.take('#x=1'), null)
  assert.equal(imp.active(), false)
  assert.equal(imp.take('#impersonation_ticket=T&x=1'), '#x=1')
  assert.equal(imp.take('#impersonation_ticket=T'), '')
  assert.equal(imp.active(), true)
})

test('exchanges once, reuses until near expiry, then exchanges again', async () => {
  const exp = (s) => Math.floor((1_000_000 + s * 1000) / 1000)
  const tok1 = jwt({ sub: '7', act: { sub: '1' }, exp: exp(900) })
  const tok2 = jwt({ sub: '7', act: { sub: '1' }, exp: exp(1800) })
  const { imp, calls, advance } = setup([
    [200, { access_token: tok1 }],
    [200, { access_token: tok2 }],
  ])
  imp.take('#impersonation_ticket=T')
  const [a, b] = await Promise.all([imp.session(GM), imp.session(GM)])
  assert.equal(calls.length, 1, 'concurrent callers share one exchange')
  assert.equal(a.token, tok1)
  assert.equal(b.token, tok1)
  assert.equal(a.sub, '7')
  assert.equal(a.act, '1')
  assert.deepEqual(calls[0], {
    grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange',
    client_id: 'party-treasure-web',
    subject_token: 'T',
    subject_token_type: 'urn:ietf:params:oauth:token-type:jwt',
    actor_token: 'GM',
    actor_token_type: 'urn:ietf:params:oauth:token-type:access_token',
    audience: 'party-treasure-web',
  })
  advance(880_000) // 20 s left: inside the 30 s margin
  assert.equal((await imp.session(GM)).token, tok2)
  assert.equal(calls.length, 2)
})

test('an ended session is dropped and reported once; other failures keep it', async () => {
  const { imp, storage } = setup([
    [500, {}],
    [400, { error: 'invalid_grant', error_description: 'impersonation session has ended' }],
  ])
  imp.take('#impersonation_ticket=T')
  await assert.rejects(imp.session(GM), (e) => !e.ended)
  assert.equal(imp.active(), true)
  await assert.rejects(imp.session(GM), /has ended/)
  assert.equal(storage.getItem('pt.impersonation'), null)
  assert.equal(imp.takeEnded(), true)
  assert.equal(imp.takeEnded(), false)
  // Until the reload, this page's calls fail rather than go out as the impersonator; no second reload.
  assert.equal(imp.active(), true)
  await assert.rejects(imp.session(GM), (e) => /has ended/.test(e.message) && !e.ended)
})

test('1rq8z: another account signed in never gets the stored token; the session ends', async () => {
  const { imp, storage, calls } = setup([[200, { access_token: jwt({ sub: '7', act: { sub: '1' }, exp: 2_000 }) }]])
  imp.take('#impersonation_ticket=T')
  await imp.session(GM)
  assert.equal((await imp.session(GM)).sub, '7')
  assert.equal((await imp.session(null)).sub, '7') // their own token has just run out: still theirs
  await assert.rejects(imp.session(OTHER), (e) => e.ended === true)
  await assert.rejects(imp.session(OTHER)) // the rest of this page: no call goes out as either
  assert.equal(calls.length, 1)
  assert.equal(storage.getItem('pt.impersonation'), null)
  assert.equal(imp.takeEnded(), true)
})

test('1rq8z: another account joining an exchange in flight gets no token', async () => {
  const { imp, storage } = setup([[200, { access_token: jwt({ sub: '7', act: { sub: '1' }, exp: 2_000 }) }]])
  imp.take('#impersonation_ticket=T')
  const [a, b] = await Promise.allSettled([imp.session(GM), imp.session(OTHER)])
  assert.equal(a.value.sub, '7')
  assert.equal(b.reason?.ended, true)
  assert.equal(storage.getItem('pt.impersonation'), null)
})

test('an exchange that lands after the session ended does not bring it back', async () => {
  const { imp, storage, advance } = setup([
    [200, { access_token: jwt({ sub: '7', act: { sub: '1' }, exp: 1_900 }) }],
    [200, { access_token: jwt({ sub: '7', act: { sub: '1' }, exp: 2_800 }) }],
  ])
  imp.take('#impersonation_ticket=T')
  await imp.session(GM)
  advance(880_000)
  const [a, b] = await Promise.allSettled([imp.session(GM), imp.session(OTHER)])
  assert.equal(a.status, 'rejected')
  assert.equal(b.reason?.ended, true)
  assert.equal(storage.getItem('pt.impersonation'), null)
})

test('stop drops it, and fails calls until the reload', async () => {
  const { imp, storage } = setup([])
  imp.take('#impersonation_ticket=T')
  imp.stop()
  assert.equal(storage.getItem('pt.impersonation'), null)
  assert.equal(imp.active(), true)
  await assert.rejects(imp.session(GM), /stopped/)
  assert.equal(imp.takeEnded(), false)
})
