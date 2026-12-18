import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import DeleteParty from './DeleteParty.jsx'

test('delete starts as a closed panel with a first step, not the destructive button', () => {
  const html = renderToStaticMarkup(<DeleteParty gameID="S1" name="Crew" chars={[]} onDeleted={() => {}} />)
  assert.match(html, /<summary><h2>Delete party<\/h2><\/summary>/)
  assert.match(html, /Delete party…/)
  assert.match(html, /restore it, with its treasure, coins, characters and invite link/)
  assert.doesNotMatch(html, /Delete Crew/)
  assert.doesNotMatch(html, /and your players/)
})

test('with players, the explanation includes them', () => {
  const html = renderToStaticMarkup(<DeleteParty gameID="S1" name="Crew" chars={[{ name: 'Pip', claimed: true, mine: false }]} onDeleted={() => {}} />)
  assert.match(html, /from you and your players/)
})

test('a Let’s Roll game says it’s deleted there and links to it, with no delete button', () => {
  const html = renderToStaticMarkup(<DeleteParty gameID="77" name="Extinction Curse" chars={[]} onDeleted={() => {}} letsRoll />)
  assert.match(html, /<summary><h2>Delete party<\/h2><\/summary>/)
  assert.match(html, /This party is the Let’s Roll game Extinction Curse, so it’s deleted there\./)
  assert.match(html, /href="[^"]*\/games\/77"/)
  assert.doesNotMatch(html, /Delete party…|<button/)
})
