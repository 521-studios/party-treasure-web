import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { IntakeLine } from './AddTreasure.jsx'
import { blankLine } from '../treasure.js'

const noop = () => {}
const render = (fields) =>
  renderToStaticMarkup(<IntakeLine line={{ ...blankLine(), id: 'l1', ref: { game_id: 'abc' }, name: 'Healing Potion', ...fields }} disabled={false} onChange={noop} onRemove={noop} />)

test('a catalog line with several versions offers a version select, blank first', () => {
  const html = render({ variants: ['Healing Potion (Minor)', 'Healing Potion (Lesser)'], variant: '' })
  assert.match(html, /aria-label="version"/)
  assert.match(html, /<option value="" selected="">Pick a version…<\/option>/)
  assert.match(html, /<option value="Healing Potion \(Minor\)">Healing Potion \(Minor\)<\/option>/)
})

test('no select for one version, a failed lookup, or a custom item', () => {
  assert.doesNotMatch(render({ variants: ['Only'] }), /aria-label="version"/)
  assert.doesNotMatch(render({ variants: null }), /aria-label="version"/)
  assert.doesNotMatch(render({ ref: { json: {} }, variants: ['A', 'B'] }), /aria-label="version"/)
})
