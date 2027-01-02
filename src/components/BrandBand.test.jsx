import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import BrandBand, { AppRows } from './BrandBand.jsx'

globalThis.window ??= { location: { href: 'https://pt/' } }
const config = { letsRollURL: 'https://lr', clientId: 'pt', sso: true }

test('the app name and its tag share one heading; no account menu when signed out (okpe)', () => {
  const html = renderToStaticMarkup(<BrandBand can={() => true} config={config} accountBase="https://auth" signedIn={false} />)
  assert.match(html, /<h1 class="menu-heading"><button[^>]*><span class="label">Party Treasure\u00a0<span class="release-tag">\(Alpha\)<\/span><\/span>/)
  assert.doesNotMatch(html, /Account menu/)
})

test('signed in: an account menu, with no bare Sign out on the band', () => {
  const html = renderToStaticMarkup(<BrandBand can={() => true} config={config} accountBase="https://auth" signedIn email="gm@example.com" />)
  assert.match(html, /aria-label="Account menu \(gm@example.com\)"/)
  assert.doesNotMatch(html, /Sign out/) // inside the closed menu
})

test('Report a problem: between the email and the account menu, signed in and switched on only; the email stays out of its picture (tpp4w.5.1)', () => {
  const band = (props) => renderToStaticMarkup(<BrandBand can={() => true} config={{ ...config, reports: true }} email="gm@example.com" {...props} />)
  const html = band({ signedIn: true })
  assert.match(html, /<span class="email" data-report-hide="true">gm@example.com<[\s\S]*aria-label="Report a problem"[\s\S]*aria-label="Account menu/)
  assert.doesNotMatch(band({ signedIn: false }), /Report a problem/)
  assert.doesNotMatch(band({ signedIn: true, config }), /Report a problem/)
})

test('the open app menu: Your account always, Admin last and only for admins (04mpl.8)', () => {
  const rows = (p) => renderToStaticMarkup(<AppRows apps={[]} {...p} />).replace(/<[^>]*>/g, '|').split('|').filter(Boolean)
  assert.deepEqual(rows({ accountHref: '/a' }), ['Your account'])
  assert.deepEqual(rows({ apps: [{ name: 'Rules reference', href: '/r' }], accountHref: '/a', adminHref: '/admin' }), ['Rules reference', 'Your account', 'Admin'])
})

test("the account button shows the sign-in's picture, kept out of a report; acting as someone, their letter (j52f2)", () => {
  const avatar = (props) => renderToStaticMarkup(<BrandBand can={() => true} config={config} accountBase="https://auth" signedIn email="gm@example.com" {...props} />).match(/account-avatar"[^>]*>(.*?)<\/span>/)[1]
  assert.match(avatar({ picture: 'https://auth/avatars/1.png' }), /^<img src="https:\/\/auth\/avatars\/1.png" alt="" data-report-hide/)
  assert.equal(avatar({}), 'G')
  assert.equal(avatar({ picture: 'https://auth/avatars/1.png', imp: { sub: '2', email: 'player@example.com' } }), 'P')
  assert.equal(avatar({ picture: 'https://auth/avatars/1.png', imp: { sub: '2', email: null } }), '?')
})
