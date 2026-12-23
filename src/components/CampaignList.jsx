import { useState } from 'react'
import { errorMessage, expectShape } from '../api/errors.js'
import { party } from '../api/party.js'
import { ulid } from '../ulid.js'
import RecentlyDeleted from './RecentlyDeleted.jsx'
import Menu from './Menu.jsx'
import { titleRef } from '../sticky.js'

// Every party the signed-in user belongs to: lets-roll campaigns and parties with no
// Let's Roll game (32oq), merged by App. Unlike the GM-only encounter builder,
// party treasure is for players AND GMs; am_gm rides along so the treasure view
// can show GM tools. Once a party is picked, the title bar's CampaignMenu switches
// (okpe). `errors` lists the sources that failed: the other's parties still show.
export default function CampaignList({ parties, errors, onSelect, onCreated, onRestored }) {
  if (parties === null) return <p className="muted">Loading parties…</p>

  return (
    <>
      <div className="title-bar" ref={titleRef}>
        <h2>Your parties</h2>
      </div>
      <section className="campaigns">
        {errors.length ? <p className="error" role="alert">Could not load {errors.join('; ')}.</p> : null}
        {parties.length === 0 ? (
          <p className="empty">
            You’re not in any parties yet. Start one below, or open the invite link your GM sent you. Let’s Roll
            campaigns you play in show up here too.
          </p>
        ) : (
          <ul className="campaign-list">
            {parties.map((g) => (
              <li key={g.id}>
                <button className="campaign" onClick={() => onSelect(g)}>
                  {g.name}
                  {g.am_gm ? <span className="gm-badge">GM</span> : null}
                </button>
              </li>
            ))}
          </ul>
        )}
        <StartParty onCreated={onCreated} />
        {onRestored ? <RecentlyDeleted onRestored={onRestored} /> : null}
      </section>
    </>
  )
}

// The title bar's campaign name (okpe): it opens the switcher, ✓ on the current party,
// and the last row goes back to the full list (start a party, recently deleted).
export function CampaignMenu({ parties, current, onSelect, onAll }) {
  const gm = (g) => (g.am_gm ? <span className="gm-badge">GM</span> : null)
  return (
    <Menu
      heading="h2"
      className="campaign-menu"
      trigger={
        <>
          <span className="campaign-name">{current.name}</span>
          {gm(current)}
        </>
      }
    >
      <ul>
        {(parties || []).map((g) => (
          <li key={g.id}>
            <button type="button" aria-current={g.id === current.id ? 'true' : undefined} onClick={() => g.id !== current.id && onSelect(g)}>
              <span className="check" aria-hidden="true">{g.id === current.id ? '✓' : ''}</span>
              <span>{g.name}</span>
              {gm(g)}
            </button>
          </li>
        ))}
        <li className="divided">
          <button type="button" onClick={onAll}>
            <span className="check" aria-hidden="true" />
            <span>All parties: start or restore a party</span>
          </button>
        </li>
      </ul>
    </Menu>
  )
}

// Start a party with no Let's Roll game; the caller is its GM. One client_ulid per
// attempt, kept after a failure so a retry whose first try landed returns that party
// instead of making a second. Create then open: onCreated opens it.
export function StartParty({ onCreated }) {
  const [name, setName] = useState('')
  const [clientUlid, setClientUlid] = useState(ulid)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const submit = (e) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return setError('Give the party a name.')
    setBusy(true)
    setError(null)
    party
      .createParty({ name: n, client_ulid: clientUlid })
      .then((p) => {
        const made = expectShape(p, 'object', 'the new party')
        setName('')
        setClientUlid(ulid())
        onCreated(made)
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setBusy(false))
  }

  return (
    <form className="start-party" onSubmit={submit}>
      <h3>Start a party</h3>
      <p className="muted">For a group that doesn’t use Let’s Roll. You’ll be its GM and can invite your players.</p>
      <label>
        Party name <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} disabled={busy} />
      </label>
      <button type="submit" disabled={busy}>
        {busy ? 'Starting…' : 'Start party'}
      </button>
      {error ? <p className="error" role="alert">{error}</p> : null}
    </form>
  )
}
