import { test } from 'node:test'
import assert from 'node:assert/strict'
import { campaignParam, campaignHref } from './url.js'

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
