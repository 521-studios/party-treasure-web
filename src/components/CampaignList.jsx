import { useState } from 'react'
import { errorMessage, expectShape } from '../api/errors.js'
import { party } from '../api/party.js'
import { ulid } from '../ulid.js'
import RecentlyDeleted from './RecentlyDeleted.jsx'

// Every party the signed-in user belongs to: lets-roll campaigns and parties with no
// Let's Roll game (32oq), merged by App. Unlike the GM-only encounter builder,
// party treasure is for players AND GMs; am_gm rides along so the treasure view
// can show GM tools. Once a party is picked, the list collapses to its name with a
// Switch control, so the treasure leads the page (fp8h). `errors` lists the sources
// that failed: the other's parties still show.
export default function CampaignList({ parties, errors, onSelect, onSwitch, onCreated, onRestored, deletedKey, selectedId }) {
  if (parties === null) return <p className="muted">Loading parties…</p>

  const picked = parties.find((g) => g.id === selectedId)
  if (picked) {
    return (
      <div className="campaign-picked">
        <h2>
          {picked.name}
          {picked.am_gm ? <span className="gm-badge" style={{ marginLeft: '0.5rem' }}>GM</span> : null}
        </h2>
        <button type="button" className="link" onClick={onSwitch} aria-label={`Switch party (current: ${picked.name})`}>
          Switch <span aria-hidden="true">▾</span>
        </button>
      </div>
    )
  }

  return (
    <section className="campaigns">
      {errors.length ? <p className="error" role="alert">Could not load {errors.join('; ')}.</p> : null}
      <h2>Your parties</h2>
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
                {g.am_gm ? <span className="gm-badge" style={{ marginLeft: '0.5rem' }}>GM</span> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
      <StartParty onCreated={onCreated} />
      {onRestored ? <RecentlyDeleted key={deletedKey} onRestored={onRestored} /> : null}
    </section>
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
