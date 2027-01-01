import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createAccess } from '@521studios/access'
import { enter, shutBy, view } from './access.js'
import { ApiError, onNotOpen, request } from './api/client.js'
import { errorMessage } from './api/errors.js'

let made = 0
const token = (apps, age) => `h.${btoa(JSON.stringify({ sub: 'p', apps, iat: Date.now() / 1000 - age, n: made++ }))}.s`
const CLOSED = ['rules-reference']
const OPEN = ['party-treasure']
const fail = (status, error) => async () => {
  throw new ApiError(status, { error })
}

// One visit, with a token of this age (seconds): which of refresh and ask were called, and what the page shows.
async function visit({ now = CLOSED, renewed = [CLOSED], age = 600, ask, ...rest }) {
  const calls = []
  const left = [...renewed]
  const access = createAccess({ app: 'party-treasure', authority: 'https://auth', storage: null, fetch: async () => Response.json({ apps: ['rules-reference'] }) })
  const { seen, invite } = await enter({
    access,
    getToken: async () => now && token(now, age),
    refresh: async () => {
      calls.push('refresh')
      if (!left.length) throw new Error('offline')
      return token(left.shift(), 0)
    },
    ask: async () => {
      calls.push('ask')
      return ask()
    },
    ...rest,
  })
  return [seen.state, invite ?? null, calls.join()]
}
const answers = (access) => async () => ({ access })

test('open: nothing else is asked', async () => {
  assert.deepEqual(await visit({ now: OPEN }), ['open', null, ''])
  assert.deepEqual(await visit({ renewed: [OPEN] }), ['open', null, 'refresh']) // opened since the token was made
})

test('signed out: the public list', async () => {
  assert.deepEqual(await visit({ now: null }), ['closed', null, ''])
})

test("a player in a Let's Roll game that uses it is let in, and the token renewed again", async () => {
  assert.deepEqual(await visit({ renewed: [CLOSED, OPEN], ask: answers('yes') }), ['open', null, 'refresh,ask,refresh'])
})

test('let in seconds after signing in, when access.check renews nothing by itself', async () => {
  assert.deepEqual(await visit({ age: 1, renewed: [OPEN], ask: answers('yes') }), ['open', null, 'ask,refresh'])
  assert.deepEqual(await visit({ age: 1, renewed: [OPEN], joined: true }), ['open', null, 'refresh'])
  assert.deepEqual(await visit({ age: 1, renewed: [], joined: true }), ['unknown', null, 'refresh'])
  assert.deepEqual(await visit({ age: 1, joined: true, acting: true }), ['closed', null, ''])
})

test('closed only when the API says no; a refusal and failures have their own pages', async () => {
  const asked = async (ask, renewed) => (await visit({ ask, ...(renewed ? { renewed } : {}) })).slice(0, 2)
  assert.deepEqual(await asked(answers('no')), ['closed', null])
  assert.deepEqual(await asked(answers('refused')), ['closed', 'refused'])
  assert.deepEqual(await asked(fail(503, 'invite_failed')), ['closed', 'failed'])
  assert.deepEqual(await asked(fail(503, 'could_not_check')), ['unknown', null])
  assert.deepEqual(await asked(async () => null), ['unknown', null])
  assert.deepEqual(await asked(answers('yes'), [CLOSED]), ['unknown', null]) // let in, but the renewal failed
  assert.deepEqual(await asked(answers('yes'), [CLOSED, CLOSED]), ['unknown', null])
})

test('unknown, and nobody is asked, when the sign-in cannot be read or renewed', async () => {
  assert.deepEqual(await visit({ renewed: [] }), ['unknown', null, 'refresh'])
  assert.deepEqual(await visit({ getToken: async () => Promise.reject(new Error('exchange failed')) }), ['unknown', null, ''])
})

test('an invite link comes first, and acting as someone asks and renews nothing', async () => {
  assert.deepEqual(await visit({ join: 'T' }), ['closed', null, 'refresh'])
  assert.deepEqual(await visit({ acting: true }), ['closed', null, ''])
})

test('a refused change tells the page; a refused read only says so', async () => {
  let told = 0
  onNotOpen(() => told++)
  const opts = { tokenProvider: async () => 't', fetchImpl: async () => Response.json({ error: 'not_open', app: 'party-treasure' }, { status: 403 }) }
  await assert.rejects(request('GET', '/x', opts), (e) => errorMessage(e) === 'Party Treasure isn’t open to this account.')
  assert.equal(told, 0)
  await assert.rejects(request('PATCH', '/x', { ...opts, body: {} }))
  assert.equal(told, 1)
  await assert.rejects(request('POST', '/x', { ...opts, fetchImpl: async () => Response.json({ error: 'only the GM can' }, { status: 403 }) }))
  assert.equal(told, 1)
})

test('view: the invite pages first, then checking, then closed or the app', () => {
  const checking = { state: 'checking', signedIn: false }
  const at = (state, rest = {}) => {
    const { seen, invite, joining, shut } = view({ status: 'authed', checking, answer: state && { seen: { state, signedIn: true } }, ...rest })
    return [seen.state, invite, joining, shut].join()
  }
  assert.equal(at(null), 'checking,,false,true')
  assert.equal(at('open'), 'open,,false,false')
  assert.equal(at('closed'), 'closed,,false,true')
  assert.equal(at('unknown'), 'unknown,,false,true')
  assert.equal(at(null, { status: 'signin', join: 'T' }), 'checking,signed-out,false,true')
  assert.equal(at(null, { join: 'T' }), 'checking,,false,true') // not the join page yet: a bad link's page depends on the answer
  for (const s of ['open', 'closed', 'unknown']) assert.equal(at(s, { join: 'T' }), `${s},,true,false`)
  assert.equal(at('closed', { join: 'T', answer: { seen: { state: 'closed' }, invite: 'refused' } }), 'closed,refused,false,true')
  assert.equal(at('closed', { badLink: true }), 'closed,bad,false,true')
  assert.equal(at('closed', { badLink: true, answer: { seen: { state: 'closed' }, invite: 'refused' } }), 'closed,refused,false,true')
  assert.equal(at('open', { badLink: true }), 'open,,false,false')
  assert.equal(at('unknown', { badLink: true }), 'unknown,,false,true')
})

test("view: the Let's Roll sentence only on the signed-in closed page; the sign-out line after signing out", () => {
  const line = (o) => view({ status: 'authed', answer: { seen: { state: 'closed', signedIn: true } }, ...o }).line
  assert.match(line(), /Let's Roll game/)
  assert.equal(line({ badLink: true }), null)
  assert.equal(line({ answer: { seen: { state: 'open', signedIn: true } } }), null)
  assert.equal(line({ status: 'signin', answer: { seen: { state: 'closed', signedIn: false } } }), null)
  assert.match(line({ signedOut: true }), /Let's Roll game/) // signed in again since
  assert.match(line({ status: 'signin', signedOut: true, answer: { seen: { state: 'closed', signedIn: false } } }), /signed out of every/)
})

test('shutBy: only the two answers about being let in', () => {
  assert.deepEqual(['invite_refused', 'invite_failed', 'not_open', undefined].map((error) => shutBy({ body: { error } })), ['refused', 'failed', null, null])
  assert.equal(shutBy(new TypeError('offline')), null)
})
