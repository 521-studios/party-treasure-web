// OIDC Authorization Code + PKCE against the configured authority (auth-service
// on staging, lets-roll's Doorkeeper in prod until its cut-over, cy73.25).
//
// The provider issues RS256 JWT *access tokens* with aud = the client_id,
// verifiable via the provider's JWKS — that is the
// token the cluster APIs (party-treasure-api) verify. So the bearer we send
// to the API is `user.access_token`, not the id_token. Access tokens expire in
// 15 min and refresh tokens are issued, so automaticSilentRenew keeps a working
// session across a long sitting.
import { UserManager, WebStorageStateStore } from 'oidc-client-ts'
import { config } from '../config.js'
import { createImpersonation } from './impersonation.js'
import { SSO_TRIED_KEY, isSessionEnded, shouldTrySilent } from './sso.js'

if (!config.authority) {
  // Fail loud: a missing authority silently breaks login otherwise.
  throw new Error('VITE_OIDC_AUTHORITY is required (the OIDC issuer URL)')
}

// Derived from the current origin so the same build works on localhost, staging,
// and prod — each origin's /auth/callback is a registered redirect on the provider.
const redirectUri = `${window.location.origin}/auth/callback`

const userManager = new UserManager({
  authority: config.authority, // discovery at ${authority}/.well-known/openid-configuration
  client_id: config.clientId,
  redirect_uri: redirectUri,
  response_type: 'code', // PKCE is applied automatically for the code flow
  scope: 'openid',
  automaticSilentRenew: true, // uses the refresh token (15-min access token)
  userStore: new WebStorageStateStore({ store: window.localStorage }),
  post_logout_redirect_uri: `${window.location.origin}/`,
})

// Signed out from any 521 app ends the SSO session, and our refresh token with it.
// Sign out only if the stored refresh token is still the one this tab used: another
// tab may have just rotated it, and its new tokens must survive our failed refresh.
if (config.sso) {
  let ownRefresh = null
  userManager.getUser().then((u) => { ownRefresh = u?.refresh_token ?? null })
  userManager.events.addUserLoaded((u) => { ownRefresh = u.refresh_token ?? null })
  userManager.events.addSilentRenewError(async (e) => {
    if (!isSessionEnded(e)) return
    const stored = await userManager.getUser()
    if (!stored || stored.refresh_token === ownRefresh) await userManager.removeUser()
  })
}

export function onUserChange(cb) {
  // Keep the exact handler references so the returned cleanup actually
  // unsubscribes (oidc-client-ts removes listeners by identity).
  const onLoaded = (u) => cb(u)
  const onGone = () => cb(null)
  userManager.events.addUserLoaded(onLoaded)
  userManager.events.addUserUnloaded(onGone)
  userManager.events.addAccessTokenExpired(onGone)
  return () => {
    userManager.events.removeUserLoaded(onLoaded)
    userManager.events.removeUserUnloaded(onGone)
    userManager.events.removeAccessTokenExpired(onGone)
  }
}

// The current query (e.g. ?campaign=) rides along as OIDC state, so a link
// opened signed-out lands on the same campaign after sign-in.
export function login() {
  return userManager.signinRedirect({ state: window.location.search })
}

// On load with no one signed in: a top-level prompt=none redirect, once per tab.
// With an auth-service session it comes back signed in; without one, with
// login_required, which the callback turns into the signed-out view (sso.md).
// Resolves false when it didn't redirect.
export async function trySilentLogin() {
  if (!shouldTrySilent({ enabled: config.sso, signedIn: Boolean(await getUser()), path: window.location.pathname, storage: window.sessionStorage })) return false
  window.sessionStorage.setItem(SSO_TRIED_KEY, '1')
  await userManager.signinRedirect({ prompt: 'none', state: window.location.search })
  return true
}

// Called on /auth/callback: exchanges the code (+ PKCE verifier) for tokens.
export function completeLogin() {
  return userManager.signinRedirectCallback()
}

// Sign out. With SSO, of every 521 app in this browser (Devon's choice, sso.md):
// clear our tokens, then auth-service's end_session with our ID token as the hint,
// back to '/'. Without it, only this app.
export async function logout() {
  if (config.sso) {
    window.sessionStorage.setItem(SSO_TRIED_KEY, '1') // the session is gone: don't try on the way back
    window.sessionStorage.setItem(SIGNED_OUT_KEY, '1') // the view we land on says what that ended
    // client_id explicitly: the library drops it whenever it sends id_token_hint.
    return userManager.signoutRedirect({ client_id: config.clientId })
  }
  await userManager.removeUser()
  window.location.assign('/')
}

// Just back from a sign-out of every 521 app: true once, then cleared (a later visit is a cold one).
const SIGNED_OUT_KEY = 'pt.sso.signedOut'
export function takeSignedOut() {
  const was = window.sessionStorage.getItem(SIGNED_OUT_KEY) === '1'
  window.sessionStorage.removeItem(SIGNED_OUT_KEY)
  return was
}

export async function getUser() {
  const user = await userManager.getUser()
  return user && !user.expired ? user : null
}

export const impersonation = createImpersonation({
  storage: window.sessionStorage,
  fetchImpl: (...a) => fetch(...a),
  tokenEndpoint: () => userManager.metadataService.getTokenEndpoint(),
  clientId: config.clientId,
})

// The impersonated session ({token, sub, act}) or null. When auth-service has
// ended it, reload so the whole app drops back to the impersonator's own view.
export async function getImpersonation() {
  if (!impersonation.active()) return null
  const user = await getUser()
  try {
    return await impersonation.session(user?.access_token)
  } catch (e) {
    if (e.ended) window.location.reload()
    throw e
  }
}

export function stopImpersonation() {
  impersonation.stop()
  window.location.reload()
}

// The target's email, for the banner. /userinfo answers an impersonated token as the target.
export async function userinfoEmail(token) {
  const res = await fetch(await userManager.metadataService.getUserInfoEndpoint(), {
    headers: { Authorization: `Bearer ${token}` },
  })
  return res.ok ? (await res.json()).email : null
}

// While impersonating, every API call carries the impersonated token, never the
// impersonator's own (a failed exchange fails the call rather than acting as them).
export async function getAccessToken() {
  if (impersonation.active()) return (await getImpersonation())?.token ?? null
  const user = await getUser()
  return user ? user.access_token : null
}
