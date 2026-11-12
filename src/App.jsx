import { useEffect, useRef, useState } from 'react'
import { getUser, getAccessToken, login, logout, completeLogin, onUserChange } from './auth/oidc.js'
import { setTokenProvider } from './api/token.js'
import CampaignList from './components/CampaignList.jsx'
import TreasureView from './components/TreasureView.jsx'

// The API clients pull the bearer from the live OIDC session.
setTokenProvider(getAccessToken)

// The selected campaign lives in the query string (`/?campaign=<id>`, as in
// encounter-builder-web), so a reload, back/forward or shared link keeps it.
const campaignParam = () => new URLSearchParams(window.location.search).get('campaign')

export default function App() {
  const [status, setStatus] = useState('loading') // loading | signin | authed
  const [error, setError] = useState(null)
  const [campaignId, setCampaignId] = useState(campaignParam)
  const [games, setGames] = useState(null)
  const campaign = games?.find((g) => String(g.id) === campaignId) ?? null // { id, name, am_gm }
  const [sub, setSub] = useState(null) // OIDC subject = the lets-roll user id (finds my characters)
  const booted = useRef(false)

  const select = (g) => {
    const id = String(g.id)
    if (id !== campaignParam()) window.history.pushState({}, '', `/?campaign=${encodeURIComponent(id)}`)
    setCampaignId(id)
  }

  useEffect(() => {
    const onPop = () => setCampaignId(campaignParam())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    if (booted.current) return // once, even under StrictMode (the auth code is single-use)
    booted.current = true
    ;(async () => {
      try {
        if (window.location.pathname === '/auth/callback') {
          await completeLogin()
          window.history.replaceState({}, '', '/') // drop the code from the URL
        }
        const user = await getUser()
        setSub(user?.profile?.sub ?? null)
        setStatus(user ? 'authed' : 'signin')
      } catch (e) {
        setError(e?.message || String(e))
        setStatus('signin')
      }
    })()
    return onUserChange((u) => {
      setSub(u?.profile?.sub ?? null)
      setStatus(u ? 'authed' : 'signin')
    })
  }, [])

  return (
    <main className="app">
      <header className="app-header">
        <h1>
          Party Treasure
          {campaign?.am_gm ? <span className="gm-badge" style={{ marginLeft: '0.5rem' }}>GM</span> : null}
        </h1>
        {status === 'authed' ? (
          <button className="link" onClick={() => logout()}>Sign out</button>
        ) : null}
      </header>

      {error ? <p className="error" role="alert">{error}</p> : null}

      {status === 'loading' ? <p className="muted">Loading…</p> : null}

      {status === 'signin' ? (
        <div className="signin">
          <p>Sign in to view your party’s treasure.</p>
          <button className="campaign" style={{ maxWidth: '12rem' }} onClick={() => login()}>
            Sign in with lets-roll
          </button>
        </div>
      ) : null}

      {status === 'authed' ? (
        <>
          <CampaignList onSelect={select} onLoad={setGames} selectedId={campaign?.id} />
          {campaign ? <TreasureView gameID={String(campaign.id)} isGM={!!campaign.am_gm} sub={sub} /> : null}
        </>
      ) : null}
    </main>
  )
}
