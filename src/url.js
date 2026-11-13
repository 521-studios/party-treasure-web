// The selected campaign lives in the query string (`/?campaign=<id>`, as in
// encounter-builder-web), so a reload, back/forward or shared link keeps it.
export const campaignParam = (search) => new URLSearchParams(search || '').get('campaign') || null

export const campaignHref = (id) => (id ? `/?campaign=${encodeURIComponent(id)}` : '/')

// Sold items are hidden unless `sold=1` is in the query; toggling keeps the campaign.
export const soldParam = (search) => new URLSearchParams(search || '').get('sold') === '1'

export const withSold = (search, on) => {
  const p = new URLSearchParams(search || '')
  if (on) p.set('sold', '1')
  else p.delete('sold')
  const s = p.toString()
  return s ? `/?${s}` : '/'
}
