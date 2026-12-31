import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { InviteField } from './Roster.jsx'

test("the invite link stays out of a problem report's picture", () => {
  assert.match(renderToStaticMarkup(<InviteField link="https://pt/#join=secret" />), /<input[^>]*data-report-hide="true"/)
})
