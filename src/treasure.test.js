import { test } from 'node:test'
import assert from 'node:assert/strict'
import { itemLabel, formatCurrency } from './treasure.js'

test('itemLabel uses the name when present', () => {
  assert.deepEqual(itemLabel({ name: '+1 Longsword', mask_label: 'a sword' }), {
    text: '+1 Longsword',
    isMasked: false,
  })
})

test('itemLabel falls back to mask_label when name is stripped (masked, non-GM)', () => {
  assert.deepEqual(itemLabel({ name: '', mask_label: 'a glowing rod' }), {
    text: 'a glowing rod',
    isMasked: true,
  })
})

test('itemLabel degrades to a placeholder when nothing is known', () => {
  assert.deepEqual(itemLabel({}), { text: 'Unknown item', isMasked: true })
})

test('formatCurrency omits zero denominations in pp→cp order', () => {
  assert.equal(formatCurrency({ pp: 1, gp: 12, sp: 5, cp: 0 }), '1 pp 12 gp 5 sp')
})

test('formatCurrency renders an em dash for empty/zero coins', () => {
  assert.equal(formatCurrency({ cp: 0, sp: 0, gp: 0, pp: 0 }), '—')
  assert.equal(formatCurrency(null), '—')
})
