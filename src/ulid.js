// A ULID: 48-bit ms timestamp + 80 random bits, Crockford base32, 26 chars. Same
// shape as party-treasure-api's internal/ulid. A client_ulid becomes the ledger
// entry's id, which ties break on, so it should sort by time (a UUID
// would scramble entries made in the same instant).
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

export function ulid(now = Date.now()) {
  let time = ''
  for (let i = 0, t = now; i < 10; i++, t = Math.floor(t / 32)) time = CROCKFORD[t % 32] + time
  const rand = crypto.getRandomValues(new Uint8Array(16)) // 256 % 32 === 0, so & 31 is uniform
  return time + Array.from(rand, (b) => CROCKFORD[b & 31]).join('')
}
