import { test } from 'node:test'
import assert from 'node:assert/strict'
import { expectShape, expectItem, expectRelease, errorMessage } from './errors.js'
import { ApiError } from './client.js'

test('expectShape passes through the expected shape', () => {
  const o = { items: [] }
  assert.equal(expectShape(o, 'object', 'x'), o)
  assert.deepEqual(expectShape([], 'array', 'x'), [])
})

test('expectShape rejects empty / non-JSON / wrong-shape bodies', () => {
  for (const bad of [null, undefined, '', 'not json', 42]) {
    assert.throws(() => expectShape(bad, 'object', 'the treasure API'), /empty or malformed response from the treasure API/)
    assert.throws(() => expectShape(bad, 'array', 'the party roster'), /the party roster/)
  }
  assert.throws(() => expectShape([], 'object', 'x')) // an array is not an entry
  assert.throws(() => expectShape({}, 'array', 'x')) // an object is not a roster
})

test('errorMessage prefers the API body error, then the message', () => {
  assert.equal(errorMessage({ body: { error: 'only the GM' }, message: 'x' }), 'only the GM')
  assert.equal(errorMessage(new Error('boom')), 'boom')
})

// fcu0.2: the API refuses a trade action for someone else's character with 403;
// the trade row must show that reason, not "API request failed: 403".
test('errorMessage shows the API 403 reason for a trade not yours', () => {
  const e = new ApiError(403, { error: 'you can only act for your own characters' })
  assert.equal(errorMessage(e), 'you can only act for your own characters')
})

test('expectItem passes the written item and rejects a different or empty one', () => {
  assert.deepEqual(expectItem({ id: 'i1', identified: true }, 'i1', 'the item update'), { id: 'i1', identified: true })
  assert.throws(() => expectItem({ id: 'i2' }, 'i1', 'the item update'), /the item update returned a different item/)
  assert.throws(() => expectItem(null, 'i1', 'the item update'), /empty or malformed/)
})

test('expectRelease passes { items, ledger } and rejects anything else', () => {
  const ok = { items: [], ledger: { id: 'U' } }
  assert.equal(expectRelease(ok), ok)
  for (const bad of [null, [], {}, { items: [] }, { ledger: {} }, { items: {}, ledger: {} }, { items: [], ledger: 'x' }]) {
    assert.throws(() => expectRelease(bad), /empty or malformed response from the release/, JSON.stringify(bad))
  }
})

test('errorMessage shows the auth error description, not the RFC 6750 code (zf78)', () => {
  assert.equal(errorMessage(new ApiError(401, { error: 'invalid_token', error_description: 'invalid token' })), 'invalid token')
  assert.equal(errorMessage(new ApiError(403, { error: 'not the GM' })), 'not the GM')
})
