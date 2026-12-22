import { useEffect, useRef, useState } from 'react'
import {
  getUser,
  getAccessToken,
  login,
  logout,
  completeLogin,
  trySilentLogin,
  checkSession,
  takeSignedOut,
  onUserChange,
  impersonation,
  getImpersonation,
  stopImpersonation,
  userinfoEmail,
} from './auth/oidc.js'
import { isNoSession } from './auth/sso.js'
import { config } from './config.js'
import { setTokenProvider } from './api/token.js'
import CampaignList from './components/CampaignList.jsx'
import TreasureView from './components/TreasureView.jsx'
import JoinParty from './components/JoinParty.jsx'
import { campaignParam, campaignHref } from './url.js'
import { fetchGames } from './api/letsroll.js'
import { party } from './api/party.js'
import { errorMessage, expectShape } from './api/errors.js'
import { afterLink, keepOpened, loadParties, mergeParties, takeJoin } from './parties.js'

// The API clients pull the bearer from the live OIDC session.
setTokenProvider(getAccessToken)

// An invite link's token, kept in this tab across the sign-in redirect (which drops the fragment).
const JOIN_KEY = 'pt.join'

// An invite link's token: keep it for this tab and drop it from the URL.
function takeJoinLink() {
  const join = takeJoin(window.location.hash)
  if (!join.token) return
  sessionStorage.setItem(JOIN_KEY, join.token)
  window.history.replaceState({}, '', window.location.pathname + window.location.search + join.rest)
  window.dispatchEvent(new Event(JOIN_KEY))
}

// auth-service's /account (public-api.md §3). lets-roll, the prod issuer until its
// cut-over (cy73.25), has none: there the authority is also the lets-roll host.
const accountURL =
  config.authority && config.authority !== config.letsRollURL
    ? `${config.authority}/account?${new URLSearchParams({ client_id: config.clientId, return_to: `${window.location.origin}/` })}`
    : null

export default function App() {
  const [status, setStatus] = useState('loading') // loading | signin | authed
  const [error, setError] = useState(null)
  const [campaignId, setCampaignId] = useState(() => campaignParam(window.location.search))
  const [games, setGames] = useState(null) // lets-roll campaigns and stub parties: { id, name, am_gm, stub }
  const [listErrors, setListErrors] = useState(null) // null until the list has loaded
  const [joinToken, setJoinToken] = useState(() => sessionStorage.getItem(JOIN_KEY))
  useEffect(() => {
    const on = () => setJoinToken(sessionStorage.getItem(JOIN_KEY))
    window.addEventListener(JOIN_KEY, on)
    return () => window.removeEventListener(JOIN_KEY, on)
  }, [])
  const campaign = games?.find((g) => g.id === campaignId) ?? null
  const [ownSub, setOwnSub] = useState(null) // OIDC subject; matched to lets-roll members' principal_id or user_id to find my characters (cy73.29)
  const [email, setEmail] = useState(null) // mine, for the account link
  const [imp, setImp] = useState(null) // { sub, email } while impersonating
  const [signedOut, setSignedOut] = useState(false) // landed here from Sign out: say it ended every 521 app
  const [deleted, setDeleted] = useState(null) // { id, name } just deleted: the notice offers Restore
  const sub = imp ? imp.sub : ownSub
  const booted = useRef(false)

  const select = (g) => {
    const id = String(g.id)
    if (id !== campaignParam(window.location.search)) window.history.pushState({}, '', campaignHref(id))
    setCampaignId(id)
    setError(null)
    setDeleted(null)
  }

  const switchCampaign = () => {
    window.history.pushState({}, '', '/')
    setCampaignId(null)
    setDeleted(null)
  }

  // Create then open (and join then open): list the party now, without a reload.
  const openParty = (p) => {
    const id = String(p.id)
    setGames((gs) => (gs?.some((g) => g.id === id) ? gs : [...(gs || []), ...mergeParties([], [p])]))
    select(p)
  }

  const endJoin = () => {
    sessionStorage.removeItem(JOIN_KEY)
    setJoinToken(null)
  }

  // A stub was linked to a Let's Roll game: the game is the party now.
  const linked = (game) => {
    setGames((gs) => afterLink(gs, campaignId, game))
    select(game)
  }

  // The GM deleted a stub (5c66): off the list, back to it, and say how to undo.
  const deletedParty = () => {
    const gone = { id: campaignId, name: campaign?.name || 'the party' }
    setGames((gs) => gs.filter((g) => g.id !== campaignId))
    switchCampaign()
    setDeleted(gone)
  }

  // A deleted stub came back: list it and open it.
  const restoredParty = (p) => {
    setDeleted(null)
    openParty(p)
  }
  const undoDelete = () => {
    setDeleted((d) => ({ ...d, busy: true }))
    party
      .restoreParty(deleted.id)
      .then((p) => {
        const back = expectShape(p, 'object', 'the restored party')
        // Opened another party meanwhile: list it back, but don't pull them away.
        if (campaignParam(window.location.search)) setGames((gs) => [...(gs || []), ...mergeParties([], [back])])
        else restoredParty(back)
      })
      .catch((e) => {
        setDeleted((d) => d && { ...d, busy: false })
        setError(errorMessage(e))
      })
  }

  // A player left their last character in a stub party: it's no longer theirs.
  const leftParty = () => {
    setGames((gs) => gs.filter((g) => g.id !== campaignId))
    switchCampaign()
  }

  // Once signed in. A party opened meanwhile (create or join) is kept: the list may predate it.
  const listed = useRef(false)
  useEffect(() => {
    if (status !== 'authed' || listed.current) return
    listed.current = true
    loadParties(fetchGames, party.listParties, errorMessage).then(({ list, errors }) => {
      setGames((gs) => keepOpened(list, gs))
      setListErrors(errors)
    })
  }, [status])

  useEffect(() => {
    document.title = campaign ? `${campaign.name} · Party Treasure` : 'Party Treasure'
  }, [campaign?.name])

  useEffect(() => {
    const onPop = () => setCampaignId(campaignParam(window.location.search))
    window.addEventListener('popstate', onPop)
    // An invite link pasted into an open tab only changes the hash: no reload, no boot.
    window.addEventListener('hashchange', takeJoinLink)
    return () => {
      window.removeEventListener('popstate', onPop)
      window.removeEventListener('hashchange', takeJoinLink)
    }
  }, [])

  // A link to a campaign you're not in: say so and drop it from the URL. Not when a
  // source failed to load: the campaign may be in it.
  useEffect(() => {
    if (!listErrors || listErrors.length || !campaignId || campaign) return
    window.history.replaceState({}, '', '/')
    setCampaignId(null)
    setError('That party link isn’t one of your parties.')
  }, [campaignId, campaign, listErrors])

  useEffect(() => {
    if (booted.current) return // once, even under StrictMode (the auth code is single-use)
    booted.current = true
    ;(async () => {
      try {
        // Back from /account with an impersonation ticket: keep it, drop it from the URL.
        const rest = impersonation.take(window.location.hash)
        if (rest !== null) window.history.replaceState({}, '', window.location.pathname + window.location.search + rest)
        const impEnded = impersonation.takeEnded()
        if (impEnded) setError('The impersonation session has ended.')
        takeJoinLink()
        if (takeSignedOut()) setSignedOut(true)
        if (window.location.pathname === '/auth/callback') {
          // login() carried the pre-sign-in query through as OIDC state. A silent
          // sign-in with no auth-service session comes back login_required: signed out, not an error.
          let state
          try {
            state = (await completeLogin())?.state
          } catch (e) {
            if (!isNoSession(e)) throw e
            state = e.state
          }
          const back = campaignParam(state)
          window.history.replaceState({}, '', campaignHref(back)) // drop the code from the URL
          setCampaignId(back)
        }
        // A stored session: refresh it now, so a sign-out in another 521 app shows at once (xhiy).
        await checkSession()
        // Not when there's a notice to show: the redirect would lose it.
        if (!impEnded && (await trySilentLogin())) return // redirecting to auth-service
        const user = await getUser()
        setOwnSub(user?.profile?.sub ?? null)
        if (user && accountURL) userinfoEmail(user.access_token).then(setEmail, () => {})
        const s = user ? await getImpersonation() : null
        if (s) {
          setImp({ sub: s.sub, email: null })
          userinfoEmail(s.token).then((e) => setImp((i) => i && { ...i, email: e }), () => {})
        }
        setStatus(user ? 'authed' : 'signin')
      } catch (e) {
        setError(e?.message || String(e))
        setStatus('signin')
      }
    })()
    return onUserChange((u) => {
      setOwnSub(u?.profile?.sub ?? null)
      setStatus(u ? 'authed' : 'signin')
    })
  }, [])

  return (
    <>
      {imp ? (
        <div className="impersonating" role="status">
          <span>
            Viewing as <strong>{imp.email || `user ${imp.sub}`}</strong> (impersonating).
          </span>
          <button onClick={stopImpersonation}>Stop</button>
        </div>
      ) : null}
      <main className="app">
        <header className="app-header">
          <h1>Party Treasure&nbsp;<span className="release-tag">(Alpha)</span></h1>
          {status === 'authed' ? (
            <span className="who">
              {accountURL && email ? (
                <span className="me">
                  <a href={accountURL}>{email}</a>
                  {imp ? <span className="as"> (as {imp.email || `user ${imp.sub}`})</span> : null}
                </span>
              ) : null}
              <button className="link" onClick={() => logout()}>Sign out</button>
            </span>
          ) : null}
        </header>

        {error ? <p className="error" role="alert">{error}</p> : null}
        {deleted && !campaign ? (
          <p className="notice" role="status">
            Deleted {deleted.name}. Restorable for 30 days.{' '}
            <button type="button" disabled={deleted.busy} onClick={undoDelete}>
              {deleted.busy ? 'Restoring…' : 'Restore'}
            </button>
          </p>
        ) : null}

        {status === 'loading' ? <p className="muted">Loading…</p> : null}

        {status === 'signin' ? (
          <div className="signin">
            {signedOut ? <p className="muted">You’re signed out of every 521 Studios app in this browser.</p> : null}
            <p>{joinToken ? 'Sign in to join the party you were invited to.' : 'Sign in to view your party’s treasure.'}</p>
            <button className="campaign" style={{ maxWidth: '12rem' }} onClick={() => login()}>
              Sign in
            </button>
          </div>
        ) : null}

        {status === 'authed' ? (
          <>
            {joinToken ? (
              <JoinParty
                key={joinToken}
                token={joinToken}
                onJoined={(p) => {
                  endJoin()
                  openParty(p)
                }}
                onCancel={endJoin}
              />
            ) : (
              <>
                <CampaignList
                  parties={listErrors ? games : null}
                  errors={listErrors || []}
                  onSelect={select}
                  onSwitch={switchCampaign}
                  onCreated={openParty}
                  onRestored={restoredParty}
                  selectedId={campaign?.id}
                />
                {campaign ? (
                  <TreasureView
                    gameID={campaign.id}
                    name={campaign.name}
                    isGM={!!campaign.am_gm}
                    sub={sub}
                    stub={campaign.stub}
                    onLeft={leftParty}
                    linkGames={(games || []).filter((g) => !g.stub && g.am_gm)}
                    onLinked={linked}
                    onDeleted={deletedParty}
                  />
                ) : null}
              </>
            )}
          </>
        ) : null}
      </main>
    </>
  )
}
