import { useEffect, useState } from 'react'
import { errorMessage, expectShape } from '../api/errors.js'
import { fetchGames } from '../api/letsroll.js'

// Lists every campaign the signed-in user belongs to. Unlike the GM-only
// encounter builder, party treasure is for players AND GMs — a player views the
// pool and their own items, a GM additionally manages it. Role (am_gm) is passed
// through on select so the treasure view can show GM affordances.
// Once a campaign is picked, the list collapses to its name with a Switch
// control, so the treasure leads the page (fp8h, as Encounter Builder's
// CampaignSwitcher). The list stays mounted only to load campaigns once.
export default function CampaignList({ onSelect, onLoad, onSwitch, selectedId }) {
  const [games, setGames] = useState(null) // null = loading
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    fetchGames()
      .then((gs) => {
        if (!alive) return
        const list = expectShape(gs, 'array', 'lets-roll campaigns')
        setGames(list)
        onLoad(list)
      })
      .catch((e) => alive && setError(errorMessage(e)))
    return () => {
      alive = false
    }
  }, [])

  if (error) return <p className="error" role="alert">Could not load campaigns: {error}</p>
  if (games === null) return <p className="muted">Loading campaigns…</p>
  if (games.length === 0) {
    return <p className="empty">You’re not in any campaigns yet. Join or create one in lets-roll.</p>
  }

  const picked = games.find((g) => g.id === selectedId)
  if (picked) {
    return (
      <div className="campaign-picked">
        <h2>
          {picked.name}
          {picked.am_gm ? <span className="gm-badge" style={{ marginLeft: '0.5rem' }}>GM</span> : null}
        </h2>
        <button type="button" className="link" onClick={onSwitch} aria-label={`Switch campaign (current: ${picked.name})`}>
          Switch <span aria-hidden="true">▾</span>
        </button>
      </div>
    )
  }

  return (
    <section className="campaigns">
      <h2>Your campaigns</h2>
      <ul className="campaign-list">
        {games.map((g) => (
          <li key={g.id}>
            <button
              className={g.id === selectedId ? 'campaign selected' : 'campaign'}
              onClick={() => onSelect(g)}
              aria-pressed={g.id === selectedId}
            >
              {g.name}
              {g.am_gm ? <span className="gm-badge" style={{ marginLeft: '0.5rem' }}>GM</span> : null}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
