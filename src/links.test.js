import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adminLink, appLinks, accountLinks } from './links.js'

const urls = { letsRollURL: 'https://lr', ebURL: 'https://eb', labURL: 'https://lab', rulesURL: 'https://rules', can: () => true }

test('app switcher: the five apps in order, Party Treasure current', () => {
  const rows = appLinks(urls)
  assert.deepEqual(rows.map((r) => [r.name, r.tag, r.href]), [
    ["Let's Roll", null, 'https://lr'],
    ['Encounter Builder', '(Alpha)', 'https://eb'],
    ['Party Treasure', '(Alpha)', '/'],
    ['Monster Lab', '(Alpha)', 'https://lab'],
    ['Rules Reference', '(Beta)', 'https://rules'],
  ])
  assert.equal(rows.filter((r) => r.current).length, 1)
})

test("in a Let's Roll game, Let's Roll opens that game; a stub party opens its home", () => {
  assert.equal(appLinks({ ...urls, campaign: { id: '42', name: 'LotR' } })[0].href, 'https://lr/games/42')
  assert.equal(appLinks({ ...urls, campaign: { id: '42', name: 'LotR' } })[0].note, 'LotR')
  assert.equal(appLinks({ ...urls, campaign: { id: '01J', name: 'Stub', stub: true } })[0].href, 'https://lr')
})

test('apps this build has no URL for are left out', () => {
  assert.deepEqual(appLinks({ letsRollURL: 'https://lr', can: () => true }).map((r) => r.name), ["Let's Roll", 'Party Treasure'])
  assert.deepEqual(appLinks({ campaign: { id: '42', name: 'LotR' }, can: () => true }).map((r) => r.name), ['Party Treasure'])
})

test('account links point at auth-service /account sections, back to here', () => {
  const rows = accountLinks({ accountBase: 'https://auth', clientId: 'pt', returnTo: 'https://pt/?campaign=1' })
  const base = 'https://auth/account?client_id=pt&return_to=https%3A%2F%2Fpt%2F%3Fcampaign%3D1'
  assert.deepEqual(rows.map((r) => r.href), [base, `${base}#security`, `${base}#tokens`])
  assert.deepEqual(accountLinks({ accountBase: null, clientId: 'pt', returnTo: '/' }), [])
})

test('apps this person can\'t see are left out, this one too; the order stays (04mpl.8)', () => {
  const can = (name) => ['rules-reference', 'lets-roll'].includes(name)
  assert.deepEqual(appLinks({ ...urls, can }).map((r) => r.name), ["Let's Roll", 'Rules Reference'])
  assert.deepEqual(appLinks({ ...urls, can: () => false }), [])
})

test('Admin: for admins only, not while acting as someone, and only where auth-service is', () => {
  const can = (n) => n === 'admin'
  assert.equal(adminLink({ accountBase: 'https://auth', imp: null, can }), 'https://auth/admin')
  assert.equal(adminLink({ accountBase: 'https://auth', imp: null, can: () => false }), null)
  assert.equal(adminLink({ accountBase: 'https://auth', imp: { sub: 'x' }, can }), null)
  assert.equal(adminLink({ accountBase: null, imp: null, can }), null)
})
