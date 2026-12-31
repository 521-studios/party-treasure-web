// Build-time config. Node-safe (no window / no top-level throw) so the API
// client's module graph can be unit-tested under `node --test`, where Vite's
// import.meta.env isn't injected. Browser-only concerns (redirect URI derived
// from window.location, authority validation) live in src/auth/oidc.js.
const env = import.meta.env ?? {}

export const config = {
  // The OIDC issuer, baked per-env via VITE_OIDC_AUTHORITY at build time.
  authority: env.VITE_OIDC_AUTHORITY,
  // lets-roll's site, for links to it: this app makes no calls there (6gju.15).
  // Set it wherever the issuer isn't lets-roll (cy73.7).
  letsRollURL: env.VITE_LETS_ROLL_URL || env.VITE_OIDC_AUTHORITY,
  clientId: env.VITE_OIDC_CLIENT_ID || 'party-treasure-web',
  // The other 521 apps, for the app switcher (okpe). Unset (local dev): left out.
  ebURL: env.VITE_EB_URL,
  labURL: env.VITE_LAB_URL,
  rulesURL: env.VITE_RULES_URL,
  // API is same-origin (CloudFront routes /api/*); '' keeps fetch paths relative.
  apiBase: env.VITE_API_BASE || '',
  // auth-service single sign-on (silent sign-in on load, sign out of every app).
  // On only where the issuer's auth-service has it (sso.md); off until then.
  sso: env.VITE_OIDC_SSO === '1',
  // The Report a problem button (tpp4w.5.1). Staging only until the whole feature is released.
  reports: env.VITE_REPORTS === '1',
  build: env.VITE_BUILD || 'dev', // the commit, sent with a report
}
