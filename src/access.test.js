import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createAccess } from '@521studios/access'
import { enter } from './access.js'
import { ApiError, onNotOpen, request } from './api/client.js'
import { errorMessage } from './api/errors.js'

const token = (apps) => `h.${btoa(JSON.stringify({ apps }))}.s`
const CLOSED = token(['rules-reference'])
const OPEN = token(['party-treasure'])
const fail = (status, error) => async () => {
  throw new ApiError(status, { error })
}

// One visit: which of refresh and ask were called, and what the page shows.
async function visit({ now = CLOSED, renewed = [CLOSED], ask, ...rest }) {
  const calls = []
  const left = [...renewed]
  const access = createAccess({ app: 'party-treasure', authority: 'https://auth', storage: null, fetch: async () => Response.json({ apps: ['rules-reference'] }) })
  const { seen, invite } = await enter({
    access,
    getToken: async () => now,
    refresh: async () => {
      calls.push('refresh')
      if (!left.length) throw new Error('offline')
      return left.shift()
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
