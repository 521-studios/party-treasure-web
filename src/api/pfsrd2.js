// Client for pfsrd2-data-api (/api/pfsrd2/*) — public game data, same-origin
// through the edge (the shared request() attaches X-Access-Token, which pfsrd2
// ignores). Used to resolve item refs to full stat blocks for rendering.
//
// Lookups take an entry id or a game_id. A released item's ref stores both; pass
// entryKey(ref), since two entries can share a game_id. (quck)
import { ApiError, request, buildHeaders, bodyHash } from './client.js'
import { getToken } from './token.js'
import { config } from '../config.js'

// Old pfsrd2 game ids look like "Equipment:123" — the colon is part of the id and
// the API matches on the RAW colon (encoding it to %3A 404s). Encode everything
// else but keep the colon, matching the pfsrd2-display harness.
function idPath(id) {
  return encodeURIComponent(id).replace(/%3A/gi, ':')
}

// Item content types, shared by the item suggest/trait/facet queries.
const ITEM_TYPES = ['equipment', 'weapons', 'armor', 'shields']

// The rules API runs one copy of itself per request in flight, and a big treasure list asks for
// hundreds of entries, so this many go at a time. { first: true } goes next: someone is waiting
// for that one. (fldru)
// ponytail: a party left mid-load still finishes its lookups; drop them if that's ever slow.
export const AT_ONCE = 16
let busy = 0
const waiting = []
async function inTurn(send, first) {
  if (busy < AT_ONCE) busy++
  else await new Promise((go) => (first ? waiting.unshift(go) : waiting.push(go)))
  let held = true
  const free = () => {
    if (!held) return
    held = false
    const next = waiting.shift()
    if (next) next() // takes this place, so busy stays
    else busy--
  }
  // A lookup that never answers (a phone that lost its connection) mustn't hold up the rest.
  const slow = setTimeout(free, 10000)
  try {
    return await send()
  } finally {
    clearTimeout(slow)
    free()
  }
}

// GET an entry. An older ref may hold only a game_id, which an item can share with a trait
// or spell: the API then answers 409 with both. Every row here is an item, so the one
// candidate that is an item is meant; two items sharing an id stay an error, never a guess. (nchoz)
async function getEntry(id, suffix, { first, ...opts }) {
  const get = (i) => inTurn(() => request('GET', `/api/pfsrd2/entries/${idPath(i)}${suffix}`, opts), first)
  try {
    return await get(id)
  } catch (e) {
    const items = e instanceof ApiError && e.status === 409 ? (e.body?.candidates || []).filter((c) => ITEM_TYPES.includes(c.type)) : []
    if (items.length !== 1 || !items[0].entry_id) throw e
    return get(items[0].entry_id)
  }
}

export const pfsrd2 = {
  // Autocomplete over items. filters = { traits, category, subcategory } from the
  // library ItemSearch. Returns [{ entry_id, game_id, name, type, level, edition, ... }].
  suggestItems: (q, filters = {}, opts = {}) => {
    const params = new URLSearchParams({ q })
    for (const t of ITEM_TYPES) params.append('type', t)
    if (filters.traits?.length) params.set('traits', filters.traits.join(','))
    if (filters.category) params.set('category', filters.category)
    if (filters.subcategory) params.set('subcategory', filters.subcategory)
    if (filters.levelMin) params.set('level_min', filters.levelMin)
    if (filters.levelMax) params.set('level_max', filters.levelMax)
    return request('GET', `/api/pfsrd2/search/suggest/unified?${params.toString()}`, opts)
  },
  // Co-occurring trait typeahead for the ItemSearch trait filter, narrowed by the
  // active facet (3rd arg { category, subcategory } from the library).
  suggestItemTraits: (prefix, selected = [], context = {}, opts = {}) => {
    const params = new URLSearchParams({ limit: '10' })
    if (prefix) params.set('q', prefix)
    for (const t of ITEM_TYPES) params.append('type', t)
    for (const t of selected) params.append('trait', t)
    if (context.category) params.set('category', context.category)
    if (context.subcategory) params.set('subcategory', context.subcategory)
    return request('GET', `/api/pfsrd2/search/traits?${params.toString()}`, opts)
  },
  // Category → subcategories map for the ItemSearch facet dropdowns.
  loadItemFacets: async (opts = {}) => {
    const params = new URLSearchParams()
    for (const t of ITEM_TYPES) params.append('type', t)
    const data = await request('GET', `/api/pfsrd2/search/facets?${params.toString()}`, opts)
    return data.categories
  },
  // The index row only ({ entry: { name, type, level, ... }, versions }): a cheap
  // lookup for an item's display name, no stat block.
  entry: (id, opts = {}) => getEntry(id, '', opts),

  // Full item/creature entry (with schema_version) for the display library's cards.
  entryFull: (id, opts = {}) => getEntry(id, '/full', opts),

  // For the library's applyItemEffect({ post }): a SIGNED raw POST that returns the
  // raw Response (the library reads res.ok/json itself). Same OAC signing as request();
  // the path (with raw-colon game_ids and a grade query) comes from the library.
  applyItemPost: async (path, bodyStr, { tokenProvider = getToken, fetchImpl = fetch } = {}) => {
    const token = await tokenProvider()
    const headers = buildHeaders(token, { json: true })
    headers['x-amz-content-sha256'] = await bodyHash(bodyStr)
    return fetchImpl(`${config.apiBase}/api/pfsrd2${path}`, {
      method: 'POST',
      headers,
      body: bodyStr,
    })
  },
}
