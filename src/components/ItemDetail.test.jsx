import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import ItemDetail from './ItemDetail.jsx'

const noop = () => {}
const base = { id: 'i1', status: 'held', owner: 'POOL', qty: 1, sale_percent: 50, sale_class: 'normal' }
const render = (item, isGM) =>
  renderToStaticMarkup(<ItemDetail item={item} isGM={isGM} gameID="1" chars={[]} onItemChange={noop} onSold={noop} onRefresh={noop} />)

const customMasked = { ...base, name: 'Rod', masked: true, identified: false, mask_label: 'Strange rod', ref: { json: { name: 'Rod' } } }
const catalogMasked = { ...base, name: 'Wand', masked: true, identified: false, mask_label: 'Plain stick', ref: { game_id: 'abc' } }
const refless = { ...base, name: 'Thing', masked: true, identified: false, mask_label: 'Odd thing', ref: {} }
const plain = { ...base, name: 'Rod', masked: false, ref: { json: { name: 'Rod' } } }

test('GM gets Identify on every masked, unidentified kind (catalog, custom, ref-less)', () => {
  assert.match(render(catalogMasked, true), />Identify</)
  assert.match(render(customMasked, true), />Identify</)
  assert.match(render(refless, true), />Identify</)
  assert.doesNotMatch(render(plain, true), />Identify</)
})

test('a player sees the mask label, never Identify or the identity', () => {
  const html = render(customMasked, false)
  assert.doesNotMatch(html, />Identify</)
  assert.match(html, /Strange rod/)
  assert.doesNotMatch(html, /\bRod\b/)
})

test('sale controls: GM only, and not on a sold item', () => {
  assert.match(render(plain, true), /class="sale-controls"/)
  assert.doesNotMatch(render(plain, false), /class="sale-controls"/)
  assert.doesNotMatch(render({ ...plain, status: 'sold' }, true), /class="sale-controls"/)
})
