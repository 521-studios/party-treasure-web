import { useEffect, useState } from 'react'
import { errorMessage, expectShape } from '../api/errors.js'
import { party } from '../api/party.js'
import { ulid } from '../ulid.js'

export const BAD_LINK = 'This invite link no longer works. Ask your GM for a new one.'

// Opened from a GM's invite link (/#join=<token>): shows the party and the
// characters this player can take (unclaimed ones and their own), or makes a new
// one. Claiming opens the party (onJoined). The token is only ever sent in bodies.
// closed: Party Treasure isn't open to this player yet, so joining also lets them in.
// onShut says why it can't: 'bad' (the link), 'refused' or 'failed'.
export default function JoinParty({ token, closed, onShut, onJoined, onCancel }) {
  const [offer, setOffer] = useState(null) // { party, characters }
  const [error, setError] = useState(null)
  const [name, setName] = useState('')
  const [clientUlid] = useState(ulid) // the new character's id, the same on every try
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    party
      .lookupInvite(token)
      .then((o) => {
        if (!alive) return
        const got = expectShape(o, 'object', 'the invite')
        if (!got.party || !Array.isArray(got.characters)) throw new Error('empty or malformed response from the invite')
        setOffer(got)
      })
      .catch((e) => {
        if (!alive) return
        if (e?.status !== 404) return setError(errorMessage(e))
        if (closed) return onShut('bad')
        setError(BAD_LINK)
      })
    return () => {
      alive = false
    }
  }, [token])

  const claim = (body) => {
    setBusy(true)
    setError(null)
    party
      .claimInvite({ token, ...body })
      .then((r) => onJoined(expectShape(r, 'object', 'the join').party))
      .catch((e) => {
        const shut = { invite_refused: 'refused', invite_failed: 'failed' }[e?.body?.error]
        if (shut) return onShut(shut)
        setError(errorMessage(e))
        setBusy(false)
      })
  }

  const create = (e) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return setError('Give your character a name.')
    claim({ name: n, client_ulid: clientUlid }) // kept on failure: a retry whose first try landed returns that character
  }

  if (!offer) {
    return (
      <section className="join-party">
        <h2>Join a party</h2>
        {error ? <p className="error" role="alert">{error}</p> : <p className="muted">Opening the invite…</p>}
        <button type="button" className="link" onClick={onCancel}>
          Back to your parties
        </button>
      </section>
    )
  }

  const mine = offer.characters.filter((c) => c.mine)
  const open = offer.characters.filter((c) => !c.mine)
  return (
    <section className="join-party">
      <h2>Join {offer.party.name}</h2>
      {offer.party.am_gm ? <p className="muted">You’re this party’s GM.</p> : null}
      {mine.length ? (
        <p>
          You already play {mine.map((c) => c.name).join(', ')} here.{' '}
          <button type="button" onClick={() => onJoined(offer.party)} disabled={busy}>
            Open the party
          </button>
        </p>
      ) : null}
      {open.length ? (
        <>
          <h3>Pick your character</h3>
          <ul className="campaign-list">
            {open.map((c) => (
              <li key={c.id}>
                <button className="campaign" onClick={() => claim({ character_id: c.id })} disabled={busy}>
                  Join as {c.name}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <form className="start-party" onSubmit={create}>
        <h3>{open.length ? 'Or make a new character' : 'Make your character'}</h3>
        <label>
          Character name <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} disabled={busy} />
        </label>
        <button type="submit" disabled={busy}>
          Join as this character
        </button>
      </form>
      {error ? <p className="error" role="alert">{error}</p> : null}
      <button type="button" className="link" onClick={onCancel}>
        Not now
      </button>
    </section>
  )
}
