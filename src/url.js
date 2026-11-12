// The selected campaign lives in the query string (`/?campaign=<id>`, as in
// encounter-builder-web), so a reload, back/forward or shared link keeps it.
export const campaignParam = (search) => new URLSearchParams(search || '').get('campaign') || null

export const campaignHref = (id) => (id ? `/?campaign=${encodeURIComponent(id)}` : '/')
