import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SSO_TRIED_KEY, shouldTrySilent, isNoSession, isSessionEnded } from './sso.js'

const store = (v) => ({ getItem: (k) => (k === SSO_TRIED_KEY ? v : null) })
const base = { enabled: true, signedIn: false, path: '/', storage: store(null) }

test('tries silent sign-in once per tab, only when signed out and SSO is on', () => {
  assert.equal(shouldTrySilent(base), true)
  assert.equal(shouldTrySilent({ ...base, enabled: false }), false)
  assert.equal(shouldTrySilent({ ...base, enabled: undefined }), false)
  assert.equal(shouldTrySilent({ ...base, signedIn: true }), false)
  assert.equal(shouldTrySilent({ ...base, path: '/auth/callback' }), false)
  assert.equal(shouldTrySilent({ ...base, storage: store('1') }), false)
})

test('no-session callback errors show the signed-out view; others stay errors', () => {
  for (const error of ['login_required', 'interaction_required', 'consent_required', 'account_selection_required']) {
    assert.equal(isNoSession({ error }), true, error)
  }
  assert.equal(isNoSession({ error: 'access_denied' }), false)
  assert.equal(isNoSession(new Error('network')), false)
  assert.equal(isNoSession(null), false)
})

test('only invalid_grant on refresh means the session ended', () => {
  assert.equal(isSessionEnded({ error: 'invalid_grant' }), true)
  assert.equal(isSessionEnded({ error: 'invalid_request' }), false)
  assert.equal(isSessionEnded(new Error('timeout')), false)
})
