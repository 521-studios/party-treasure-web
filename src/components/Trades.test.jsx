import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { OfferForm } from './Trades.jsx'

const noop = () => {}
const render = (frozen, isGM = false) =>
  renderToStaticMarkup(<OfferForm gameID="g1" chars={[]} items={[]} mine={['POOL']} isGM={isGM} frozen={frozen} onChanged={noop} onOffered={noop} />)

test('a frozen party disables Offer and says why (4hio)', () => {
  const html = render(true)
  assert.match(html, /<button type="submit" disabled="" aria-describedby="offer-frozen">Offer<\/button>/)
  assert.match(html, /<h3>Offer a trade<\/h3><p id="offer-frozen"[^>]*>Moving this party into Let’s Roll didn’t finish/)
  assert.match(html, /Your GM can finish it\./)
  assert.match(render(true, true), /Use Finish linking above\./)
})

test('an unfrozen party can offer', () => {
  const html = render(false)
  assert.match(html, /<button type="submit">Offer<\/button>/)
  assert.doesNotMatch(html, /offer-frozen/)
})
