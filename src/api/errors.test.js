import { test } from 'node:test'
import assert from 'node:assert/strict'
import { expectShape, errorMessage } from './errors.js'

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
