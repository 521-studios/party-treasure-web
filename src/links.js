// The brand band's menus (okpe, TEAM.md "Design: common patterns"). The addresses come from
// build config; can(name) leaves out the apps this person can't see (04mpl.8).

// The 521 apps, in the order every app lists them. Rows whose URL this build doesn't
// know (local dev) are left out. In a Let's Roll game, Let's Roll opens that game.
export function appLinks({ letsRollURL, ebURL, labURL, rulesURL, campaign, can }) {
  const game = letsRollURL && campaign && !campaign.stub ? `${letsRollURL}/games/${encodeURIComponent(campaign.id)}` : null
  return [
    { app: 'lets-roll', name: "Let's Roll", tag: null, href: game || letsRollURL, note: game ? campaign.name : null },
    { app: 'encounter-builder', name: 'Encounter Builder', tag: '(Alpha)', href: ebURL },
    { app: 'party-treasure', name: 'Party Treasure', tag: '(Alpha)', href: '/', current: true },
    { app: 'monster-lab', name: 'Monster Lab', tag: '(Alpha)', href: labURL },
    { app: 'rules-reference', name: 'Rules reference', tag: '(Beta)', href: rulesURL },
  ].filter((a) => a.href && can(a.app))
}

// auth-service's /account sections, back to returnTo. None when the issuer has no
// /account (lets-roll's Doorkeeper, local dev): then the menu holds only Sign out.
export function accountLinks({ accountBase, clientId, returnTo }) {
  if (!accountBase) return []
  const url = `${accountBase}/account?${new URLSearchParams({ client_id: clientId, return_to: returnTo })}`
  return [
    { name: 'Account settings', href: url },
    { name: 'Password and sign-in', href: `${url}#security` },
    { name: 'API tokens', href: `${url}#tokens` },
  ]
}

// auth-service's admin pages, for admins as themselves; null for everyone else.
export const adminLink = ({ accountBase, imp, can }) => (accountBase && !imp && can('admin') ? `${accountBase}/admin` : null)
