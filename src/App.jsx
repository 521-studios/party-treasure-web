import { useEffect, useRef, useState } from 'react'
import { getUser, getAccessToken, login, logout, completeLogin, onUserChange } from './auth/oidc.js'
import { setTokenProvider } from './api/token.js'
import CampaignList from './components/CampaignList.jsx'
import TreasureView from './components/TreasureView.jsx'
import { campaignParam, campaignHref } from './url.js'

// The API clients pull the bearer from the live OIDC session.
setTokenProvider(getAccessToken)

export default function App() {
  const [status, setStatus] = useState('loading') // loading | signin | authed
  const [error, setError] = useState(null)
  const [campaignId, setCampaignId] = useState(() => campaignParam(window.location.search))
  const [games, setGames] = useState(null)
  const campaign = games?.find((g) => String(g.id) === campaignId) ?? null // { id, name, am_gm }
  const [sub, setSub] = useState(null) // OIDC subject; matched to lets-roll members' principal_id or user_id to find my characters (cy73.29)
  const booted = useRef(false)

  const select = (g) => {
    const id = String(g.id)
    if (id !== campaignParam(window.location.search)) window.history.pushState({}, '', campaignHref(id))
    setCampaignId(id)
    setError(null)
  }

  const switchCampaign = () => {
    window.history.pushState({}, '', '/')
    setCampaignId(null)
  }

  useEffect(() => {
    document.title = campaign ? `${campaign.name} · Party Treasure` : 'Party Treasure'
  }, [campaign?.name])

  useEffect(() => {
    const onPop = () => setCampaignId(campaignParam(window.location.search))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // A link to a campaign you're not in: say so and drop it from the URL.
  useEffect(() => {
    if (!games || !campaignId || campaign) return
    window.history.replaceState({}, '', '/')
    setCampaignId(null)
    setError('That campaign link isn’t one of your campaigns.')
  }, [games, campaignId, campaign])

  useEffect(() => {
    if (booted.current) return // once, even under StrictMode (the auth code is single-use)
    booted.current = true
    ;(async () => {
      try {
        if (window.location.pathname === '/auth/callback') {
          // login() carried the pre-sign-in query through as OIDC state.
          const back = campaignParam((await completeLogin())?.state)
          window.history.replaceState({}, '', campaignHref(back)) // drop the code from the URL
          setCampaignId(back)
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
        <h1>Party Treasure</h1>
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
            Sign in
          </button>
        </div>
      ) : null}

      {status === 'authed' ? (
        <>
          <CampaignList onSelect={select} onLoad={setGames} onSwitch={switchCampaign} selectedId={campaign?.id} />
          {campaign ? <TreasureView gameID={String(campaign.id)} isGM={!!campaign.am_gm} sub={sub} /> : null}
        </>
      ) : null}
    </main>
  )
}
