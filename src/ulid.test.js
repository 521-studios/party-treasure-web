import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ulid } from './ulid.js'

test('ulid is 26 Crockford chars and sorts by time', () => {
  const a = ulid(1_700_000_000_000)
  const b = ulid(1_700_000_000_001)
  assert.match(a, /^[0-9A-HJKMNP-TV-Z]{26}$/)
  assert.ok(a < b)
  assert.equal(ulid(0).slice(0, 10), '0000000000')
  // The max 48-bit time encodes as 7ZZZZZZZZZ, the ULID spec's upper bound.
  assert.equal(ulid(2 ** 48 - 1).slice(0, 10), '7ZZZZZZZZZ')
  assert.notEqual(ulid(5), ulid(5))
})
