import { test } from 'node:test'
import assert from 'node:assert/strict'
import { campaignParam, campaignHref, soldParam, withSold } from './url.js'

test('campaignParam reads ?campaign, null when absent or empty', () => {
  assert.equal(campaignParam('?campaign=12'), '12')
  assert.equal(campaignParam('campaign=12&x=1'), '12')
  assert.equal(campaignParam('?x=1'), null)
  assert.equal(campaignParam('?campaign='), null)
  assert.equal(campaignParam(''), null)
  assert.equal(campaignParam(undefined), null) // OIDC state when login carried none
})

test('campaignHref builds the URL and round-trips through campaignParam', () => {
  assert.equal(campaignHref('12'), '/?campaign=12')
  assert.equal(campaignHref(null), '/')
  const odd = 'a&b=c'
  assert.equal(campaignParam(campaignHref(odd).slice(1)), odd)
})

test('sold toggle: off unless sold=1, and toggling keeps the campaign', () => {
  assert.equal(soldParam('?campaign=1'), false)
  assert.equal(soldParam('?campaign=1&sold=1'), true)
  assert.equal(soldParam(undefined), false)
  assert.equal(withSold('?campaign=1', true), '/?campaign=1&sold=1')
  assert.equal(withSold('?campaign=1&sold=1', false), '/?campaign=1')
  assert.equal(withSold('', false), '/')
  assert.equal(campaignParam(withSold('?campaign=a%26b', true).slice(1)), 'a&b')
})
