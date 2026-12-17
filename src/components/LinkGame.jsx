import { useState } from 'react'
import { errorMessage, expectShape } from '../api/errors.js'
import { party } from '../api/party.js'
import { characterStatus, defaultMap, mapProblem, linkError, players } from '../parties.js'

// A stub's GM links the party to a Let's Roll game they run (32oq.3), one-way: pick
// the game, check which character becomes which (or stays here as their NPC), see
// who loses access, then link. Or create a new game from the party (32oq.5): each
// character comes across as itself. onLinked(game) opens the game's party.
export default function LinkGame({ gameID, games, chars, onLinked }) {
  const [game, setGame] = useState('')
  const [proposal, setProposal] = useState(null)
  const [map, setMap] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [createError, setCreateError] = useState(null)

  const pick = (id) => {
    setGame(id)
    setProposal(null)
    setError(null)
    if (!id) return
    setBusy(true)
    party
      .getAdoption(gameID, id)
      .then((p) => {
        const got = expectShape(p, 'object', 'the link proposal')
        setProposal(got)
        setMap(defaultMap(got))
      })
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setBusy(false))
  }

  const problem = proposal ? mapProblem(map, proposal.lets_roll_characters) : null
  const link = () => {
    const name = proposal.game?.name || 'that game'
    if (!window.confirm(`Link this party to ${name}? This can’t be undone: Let’s Roll will decide who is in the party.`)) return
    setBusy(true)
    setError(null)
    party
      .adopt(gameID, { game_id: game, map })
      .then(() => onLinked({ id: game, name: proposal.game?.name, am_gm: true }))
      .catch((e) => {
        setError(linkError(e, errorMessage(e)))
        setBusy(false)
      })
  }

  const create = () => {
    if (!window.confirm('Create a Let’s Roll game from this party? This can’t be undone: Let’s Roll will decide who is in the party.')) return
    setBusy(true)
    setCreateError(null)
    party
      .createGame(gameID)
      .then((p) => {
        const got = expectShape(p, 'object', 'the new game')
        onLinked({ id: got.lets_roll_game_id, name: got.name, am_gm: true })
      })
      .catch((e) => {
        const msg = linkError(e, errorMessage(e), 'Create game')
        setCreateError(msg.charAt(0).toUpperCase() + msg.slice(1))
        setBusy(false)
      })
  }
  const waiting = players(chars)

  return (
    <details className="link-game">
      <summary>
        <h2>Link to a Let’s Roll game</h2>
      </summary>
      <p className="muted">Move this party into Let’s Roll: as a new game, or into a game you already run. Its treasure comes along.</p>
      <h3>A new game</h3>
      <p className="muted">Make a Let’s Roll game from this party: every character comes along as itself, with its treasure.</p>
      {waiting.length ? (
        <p className="warn" role="status">
          {waiting.length === 1 ? `${waiting[0]}’s player` : `The players of ${waiting.join(', ')}`} won’t see this party until they open the game in Let’s Roll and click
          Join game.
        </p>
      ) : null}
      <button type="button" disabled={busy} onClick={create}>
        Create game
      </button>
      {createError ? (
        <p className="error" role="alert">
          {createError}
        </p>
      ) : null}
      <h3>A game you run</h3>
      <p className="muted">Let’s Roll’s characters and players take over.</p>
      {games.length ? (
        <label>
          Game{' '}
          <select value={game} disabled={busy} onChange={(e) => pick(e.target.value)}>
            <option value="">Choose a game…</option>
            {games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <p className="empty">You don’t run any Let’s Roll games.</p>
      )}
      {proposal ? (
        <>
          {proposal.characters.length ? (
            <table className="link-map">
              <thead>
                <tr>
                  <th scope="col">This party</th>
                  <th scope="col">Becomes</th>
                </tr>
              </thead>
              <tbody>
                {proposal.characters.map((c) => (
                  <tr key={c.id}>
                    <td>
                      {c.name} <span className="muted">({characterStatus(c)})</span>
                    </td>
                    <td>
                      <select aria-label={`${c.name} becomes`} value={map[c.id] ?? ''} disabled={busy} onChange={(e) => setMap((m) => ({ ...m, [c.id]: e.target.value }))}>
                        <option value="">Stays here as your NPC</option>
                        {proposal.lets_roll_characters.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.player ? `${l.name} (${l.player})` : l.name}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="muted">This party has no characters; only its pool moves.</p>
          )}
          {proposal.losing_access.length ? (
            <p className="warn" role="status">
              {proposal.losing_access.length === 1 ? `${proposal.losing_access[0]}’s player isn’t` : `The players of ${proposal.losing_access.join(', ')} aren’t`} in {proposal.game?.name || 'that game'}, so
              they’ll lose this party when you link. Invite them to the game in Let’s Roll first, or link anyway.
            </p>
          ) : null}
          {problem ? <p className="error">{problem}</p> : null}
          <button type="button" disabled={busy || !!problem} onClick={link}>
            Link to {proposal.game?.name || 'this game'}
          </button>
        </>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </details>
  )
}
