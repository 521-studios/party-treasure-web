// Single sign-on with auth-service (521-architect sso.md). Pure, so it's testable
// under node; src/auth/oidc.js does the redirects.

// This tab already tried a silent sign-in: don't again, or a signed-out user loops.
export const SSO_TRIED_KEY = 'pt.sso.tried'

// prompt=none answers these when there's no session to use (OIDC Core 3.1.2.6).
const NO_SESSION = new Set(['login_required', 'interaction_required', 'consent_required', 'account_selection_required'])

// Try a top-level prompt=none redirect on load: SSO is on for this build, no one is
// signed in here, we aren't mid-callback, and this tab hasn't tried yet.
export function shouldTrySilent({ enabled, signedIn, path, storage }) {
  return Boolean(enabled) && !signedIn && path !== '/auth/callback' && !storage.getItem(SSO_TRIED_KEY)
}

// A callback error that only means "no session": show the signed-out view, not an error.
export function isNoSession(err) {
  return NO_SESSION.has(err?.error)
}

// A refresh that failed because the SSO session ended (signed out from any app).
export function isSessionEnded(err) {
  return err?.error === 'invalid_grant'
}
