// The brand band's menus (okpe, TEAM.md "Design: common patterns"): a fixed list per
// environment from build config, nothing fetched, so a missing app can't break them.

// The 521 apps, in the order every app lists them. Rows whose URL this build doesn't
// know (local dev) are left out. In a Let's Roll game, Let's Roll opens that game.
export function appLinks({ letsRollURL, ebURL, labURL, rulesURL, campaign }) {
  const game = letsRollURL && campaign && !campaign.stub ? `${letsRollURL}/games/${encodeURIComponent(campaign.id)}` : null
  return [
    { name: "Let's Roll", tag: null, href: game || letsRollURL, note: game ? campaign.name : null },
    { name: 'Encounter Builder', tag: '(Alpha)', href: ebURL },
    { name: 'Party Treasure', tag: '(Alpha)', href: '/', current: true },
    { name: 'Monster Lab', tag: '(Alpha)', href: labURL },
    { name: 'Rules reference', tag: '(Beta)', href: rulesURL },
  ].filter((a) => a.href)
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
