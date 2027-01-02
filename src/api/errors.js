import { isNotOpen } from '@521studios/access'

// Prefer the API's specific error reason (ApiError carries the parsed
// body, e.g. { error: "only the GM can release treasure" }) over the generic
// "request failed: 400" message. Falls back for non-API errors.
export function errorMessage(e) {
  if (isNotOpen(e?.status, e?.body)) return 'Party Treasure isn’t open to this account.'
  // Auth 401/403s (public-api.md §2) put an RFC 6750 code in error and the text in error_description.
  if (e && e.body && typeof e.body === 'object' && (e.body.error_description || e.body.error)) {
    return e.body.error_description || e.body.error
  }
  return (e && e.message) || String(e)
}

// A 200 with an empty or non-JSON body parses to null or text. Treat that as a
// failure so the view shows an error instead of "Loading…" forever.
export function expectShape(value, shape, what) {
  const ok =
    shape === 'array' ? Array.isArray(value) : value !== null && typeof value === 'object' && !Array.isArray(value)
  if (!ok) throw new Error(`empty or malformed response from ${what}`)
  return value
}

// An item write's 200 must be the item that was written.
export function expectItem(value, id, what) {
  const item = expectShape(value, 'object', what)
  if (item.id !== id) throw new Error(`${what} returned a different item`)
  return item
}

// A release's 2xx must be { items: [], ledger: {} }, or it can't be compared or shown.
export function expectRelease(value) {
  const out = expectShape(value, 'object', 'the release')
  if (!Array.isArray(out.items) || !out.ledger || typeof out.ledger !== 'object') {
    throw new Error('empty or malformed response from the release')
  }
  return out
}
