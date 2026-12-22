import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import BrandBand from './BrandBand.jsx'

globalThis.window ??= { location: { href: 'https://pt/' } }
const config = { letsRollURL: 'https://lr', clientId: 'pt', sso: true }

test('the app name and its tag share one heading; no account menu when signed out (okpe)', () => {
  const html = renderToStaticMarkup(<BrandBand config={config} accountBase="https://auth" signedIn={false} />)
  assert.match(html, /<h1 class="menu-heading"><button[^>]*><span class="label">Party Treasure\u00a0<span class="release-tag">\(Alpha\)<\/span><\/span>/)
  assert.doesNotMatch(html, /Account menu/)
})

test('signed in: an account menu, with no bare Sign out on the band', () => {
  const html = renderToStaticMarkup(<BrandBand config={config} accountBase="https://auth" signedIn email="gm@example.com" />)
  assert.match(html, /aria-label="Account menu \(gm@example.com\)"/)
  assert.doesNotMatch(html, /Sign out/) // inside the closed menu
})
