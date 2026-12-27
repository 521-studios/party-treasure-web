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

test('a realized value shows above the card and replaces freeform loot\'s own value; a player never sees it on hidden loot (5nf0)', () => {
  const gem = { ...plain, ref: { json: { name: 'Rod', value_cp: 900 } } }
  assert.match(render(gem, false), /9 gp/)
  const html = render({ ...gem, qty: 2, value_cp: 400 }, false)
  assert.match(html, /Worth 4 gp each, set when it was released\./)
  assert.doesNotMatch(html, /9 gp/)
  assert.match(render({ ...plain, value_cp: 0 }, false), /Worth 0 gp, set/)
  for (const ref of [{ game_id: 'abc' }, { base: { game_id: 'abc' }, json: { name: 'Rod' } }, {}])
    assert.match(render({ ...plain, ref, value_cp: 400 }, false), /Worth 4 gp, set/, JSON.stringify(ref))
  assert.doesNotMatch(render(plain, false), /Worth/)
  assert.doesNotMatch(render({ ...customMasked, value_cp: 400 }, false), /Worth|4 gp/)
})
