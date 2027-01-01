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
  onRenewal,
  onUserChange,
  renewSignIn,
  refreshAccessToken,
  impersonation,
  getImpersonation,
  stopImpersonation,
  userinfoEmail,
} from './auth/oidc.js'
import { ClosedNotice, ClosedPage } from '@521studios/access'
import { access, enter } from './access.js'
import { config } from './config.js'
import { setTokenProvider } from './api/token.js'
import { onNotOpen, underWay } from './api/client.js'
import CampaignList, { CampaignMenu } from './components/CampaignList.jsx'
import BrandBand from './components/BrandBand.jsx'
import { headRef } from './sticky.js'
import TreasureView from './components/TreasureView.jsx'
import JoinParty, { BAD_LINK } from './components/JoinParty.jsx'
import { campaignParam, campaignHref } from './url.js'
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

// auth-service's host, for the account menu's /account links (public-api.md §3).
// lets-roll, the issuer in local dev, has no /account: there the authority is also the lets-roll host.
const accountBase = config.authority && config.authority !== config.letsRollURL ? config.authority : null

// A change on its way, a report being written, an invite link (it shows only once), the field
// being typed in, a game picked to link to, or anything typed in a form. An open form isn't
// enough: some always are.
const unsaved = () =>
  underWay() ||
  Boolean(document.querySelector('dialog[open], main input[readonly], .offer-form input:checked')) ||
  Boolean(document.activeElement?.matches('main input:not([type=search], [type=checkbox])')) ||
  [...document.querySelectorAll('main form input:not([type=checkbox]), .link-game select')].some((el) => el.value.trim())

// What's typed on the page, for someone whose changes are no longer saved.
const typed = () =>
  [...document.querySelectorAll('main input:not([type=checkbox], [type=radio], [type=search]), main textarea')]
    .filter((el) => el.value.trim())
    .map((el) => `${(el.getAttribute('aria-label') || el.labels?.[0]?.textContent || 'Text').trim()}: ${el.value}`)
    .join('\n')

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
  const [email, setEmail] = useState(null) // mine, for the account link
  const [imp, setImp] = useState(null) // { sub, email } while impersonating
  const [signedOut, setSignedOut] = useState(false) // landed here from Sign out: say it ended every 521 app
  const [deleted, setDeleted] = useState(null) // { id, name } just deleted: the notice offers Restore
  const [renewing, setRenewing] = useState(false) // the sign-in needs renewing, and there's unsaved work
  const [gate, setGate] = useState({}) // enter()'s answer, and the question it answers (key)
  const [asked, setAsked] = useState(0) // Try again
  const [badLink, setBadLink] = useState(false) // came by an invite link that no longer works
  const [closedNow, setClosedNow] = useState(null) // closed while open here: '', or what became of Copy
  const booted = useRef(false)
  const ready = useRef(false) // boot is done: until then the callback page's user isn't final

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

  // Is Party Treasure open to this person? Until this question is answered, nothing is said.
  const gateKey = [status, joinToken, asked].join()
  useEffect(() => {
    if (status === 'loading') return
    let current = true
    enter({ access, getToken: getAccessToken, refresh: refreshAccessToken, ask: party.askAccess, acting: impersonation.active(), join: joinToken }).then((g) => {
      if (!current) return
      if (badLink && g.seen.state === 'open') setError(BAD_LINK)
      setGate({ key: gateKey, seen: g.seen, invite: g.invite || (badLink && g.seen.state === 'closed' ? 'bad' : null) })
    })
    return () => {
      current = false
    }
  }, [gateKey])
  useEffect(() => onNotOpen(() => setClosedNow((was) => was ?? '')), [])
  const answered = gate.key === gateKey
  const seen = answered ? gate.seen : access.checking
  const invite = joinToken && status === 'signin' ? 'signed-out' : answered ? gate.invite : null
  const joining = joinToken && status === 'authed' && seen.state !== 'checking' && !invite
  const shut = Boolean(invite) || (seen.state !== 'open' && !joining)
  const cantJoin = (why) => {
    if (why !== 'bad') return setGate((g) => ({ ...g, invite: why }))
    setBadLink(true) // without the link, they may still get in by a Let's Roll game
    endJoin()
  }
  const retry = () => (joinToken ? setGate((g) => ({ ...g, invite: null })) : setAsked((n) => n + 1))
  const copyTyped = () => {
    const text = typed()
    if (!text) return setClosedNow('There’s no typed text on this page.')
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(text))
      .then(
        () => setClosedNow('Copied.'),
        () => setClosedNow('Could not copy: select the text and copy it.'),
      )
  }

  // Once signed in and let in. A party opened meanwhile (create or join) is kept: the list may predate it.
  const listed = useRef(false)
  useEffect(() => {
    if (status !== 'authed' || seen.state !== 'open' || listed.current) return
    listed.current = true
    loadParties(party.listGames, party.listParties, errorMessage).then(({ list, errors }) => {
      setGames((gs) => keepOpened(list, gs))
      setListErrors(errors)
    })
  }, [status, seen.state])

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
        takeJoinLink()
        if (takeSignedOut()) setSignedOut(true)
        if (window.location.pathname === '/auth/callback') {
          // login() carried the pre-sign-in query through as OIDC state. A silent
          // sign-in with no auth-service session comes back too: signed out, not an error.
          let back = null
          try {
            back = campaignParam(await completeLogin())
          } finally {
            window.history.replaceState({}, '', campaignHref(back)) // drop the code from the URL
          }
          setCampaignId(back)
        }
        // A stored session: refresh it now, so a sign-out in another 521 app shows at once (xhiy).
        await checkSession()
        // After the check, which may leave to renew the sign-in: the notice waits for the way back.
        const impEnded = impersonation.takeEnded()
        if (impEnded) setError('The impersonation session has ended.')
        // Not when there's a notice to show: the redirect would lose it.
        if (!impEnded && (await trySilentLogin())) return // redirecting to auth-service
        const user = await getUser()
        if (user && accountBase) userinfoEmail(user.access_token).then(setEmail, () => {})
        const s = user ? await getImpersonation() : null
        if (s) {
          setImp({ sub: s.sub, email: null })
          userinfoEmail(s.token).then((e) => setImp((i) => i && { ...i, email: e }), () => {})
        }
        ready.current = true
        setStatus(user ? 'authed' : 'signin')
      } catch (e) {
        ready.current = true
        setError(e?.message || String(e))
        setStatus('signin')
      }
    })()
    onRenewal(unsaved, setRenewing)
    return onUserChange((u) => {
      if (ready.current) setStatus(u ? 'authed' : 'signin')
    })
  }, [])

  let closedLine = null
  if (signedOut && status === 'signin') closedLine = "You're signed out of every 521 Studios app in this browser."
  else if (seen.state === 'closed' && seen.signedIn && !invite) closedLine = "Does your Let's Roll game use Party Treasure? Open it from the app menu in that game."

  return (
    <>
      <div className="sticky-head" ref={headRef}>
        {imp ? (
          <div className="impersonating" role="status">
            <span>
              Viewing as <strong data-report-hide>{imp.email || `user ${imp.sub}`}</strong> (impersonating).
            </span>
            <button onClick={stopImpersonation}>Stop</button>
          </div>
        ) : null}
        <BrandBand config={config} accountBase={accountBase} campaign={campaign} signedIn={status === 'authed'} email={email} imp={imp} can={seen.can} onSignOut={() => logout()} />
        {renewing ? (
          <p className="renew" role="alert">
            Your sign-in has run out, so changes may not save. Renewing it reloads the page: copy anything you haven’t saved first.{' '}
            <button type="button" onClick={() => renewSignIn()}>
              Renew sign-in
            </button>
          </p>
        ) : null}
        {closedNow !== null && !shut ? (
          <>
            <ClosedNotice app="party-treasure" onCopy={copyTyped} />
            <p className="copied" role="status">{closedNow}</p>
          </>
        ) : null}
      </div>
      {shut ? (
        <>
          {error ? <p className="error shut-error" role="alert">{error}</p> : null}
          <ClosedPage
            seen={seen}
            email={imp ? imp.email : email}
            invite={invite}
            line={closedLine}
            onSignIn={() => login()}
            onSignUp={accountBase ? () => window.location.assign(`${accountBase}/signup`) : undefined}
            onSwitch={imp ? undefined : () => login({ switching: true })}
            onRetry={retry}
          />
        </>
      ) : (
        <main className="app">
          {error ? <p className="error" role="alert">{error}</p> : null}
          {deleted && !campaign ? (
            <p className="notice" role="status">
              Deleted {deleted.name}. Restorable for 30 days.{' '}
              <button type="button" disabled={deleted.busy} onClick={undoDelete}>
                {deleted.busy ? 'Restoring…' : 'Restore'}
              </button>
            </p>
          ) : null}

          {status === 'signin' ? (
            <div className="signin">
              {signedOut ? <p className="muted">You’re signed out of every 521 Studios app in this browser.</p> : null}
              <p>Sign in to view your party’s treasure.</p>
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
                  closed={seen.state === 'closed'}
                  onShut={cantJoin}
                  onJoined={(p) => {
                    endJoin()
                    openParty(p)
                  }}
                  onCancel={endJoin}
                />
              ) : (
                <>
                  {campaign ? (
                    <TreasureView
                      gameID={campaign.id}
                      name={campaign.name}
                      isGM={!!campaign.am_gm}
                      stub={campaign.stub}
                      switcher={<CampaignMenu parties={games} current={campaign} onSelect={select} onAll={switchCampaign} />}
                      onLeft={leftParty}
                      linkGames={(games || []).filter((g) => !g.stub && g.am_gm)}
                      onLinked={linked}
                      onDeleted={deletedParty}
                    />
                  ) : (
                    <CampaignList parties={listErrors ? games : null} errors={listErrors || []} onSelect={select} onCreated={openParty} onRestored={restoredParty} />
                  )}
                </>
              )}
            </>
          ) : null}
        </main>
      )}
    </>
  )
}
