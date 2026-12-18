import { useEffect, useRef, useState } from 'react'
import { errorMessage } from '../api/errors.js'
import { party } from '../api/party.js'
import { config } from '../config.js'
import { deleteWarning, players } from '../parties.js'

// A stub's GM deletes the party (5c66). It disappears for everyone at once, and the
// GM can restore it for 30 days from Recently deleted; then it's erased. Two steps:
// open the panel, then confirm with the party's name on the button. A party that
// is a Let's Roll game (letsRoll) is deleted there: the panel says so and links it.
export default function DeleteParty({ gameID, name, chars, onDeleted, letsRoll = false }) {
  if (letsRoll) return <LetsRollDelete gameID={gameID} name={name} />
  return <StubDelete gameID={gameID} name={name} chars={chars} onDeleted={onDeleted} />
}

// Linking is one-way, so there's no unlinking to offer: only Let's Roll can delete it.
export function LetsRollDelete({ gameID, name }) {
  return (
    <details className="delete-party">
      <summary>
        <h2>Delete party</h2>
      </summary>
      <p className="muted">
        This party is the Let’s Roll game {name}, so it’s deleted there.{' '}
        <a className="link" href={`${config.letsRollURL}/games/${gameID}`} target="_blank" rel="noreferrer">
          Open {name} in Let’s Roll
        </a>
      </p>
    </details>
  )
}

function StubDelete({ gameID, name, chars, onDeleted }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const who = players(chars)
  const warning = deleteWarning(who)
  // The focused button unmounts on each step, so move focus to its replacement:
  // Cancel when the confirm opens (never the destructive button), back after it.
  const cancelRef = useRef(null)
  const startRef = useRef(null)
  const stepped = useRef(false)
  useEffect(() => {
    if (!stepped.current) return
    ;(confirming ? cancelRef : startRef).current?.focus()
  }, [confirming])
  const step = (on) => {
    stepped.current = true
    setConfirming(on)
  }

  const remove = () => {
    setBusy(true)
    setError(null)
    party
      .deleteParty(gameID)
      .then(() => onDeleted())
      .catch((e) => {
        setError(errorMessage(e))
        setBusy(false)
      })
  }

  return (
    <details className="delete-party">
      <summary>
        <h2>Delete party</h2>
      </summary>
      <p className="muted">
        Deleting hides this party from you{who.length ? ' and your players' : ''} straight away. For 30 days you can
        restore it, with its treasure, coins, characters and invite link, from Recently deleted under Your parties.
        After that it’s erased for good.
      </p>
      {/* Always mounted, so the warning is announced when the confirm step fills it. */}
      <div aria-live="polite">
        {confirming && warning ? <p className="warn">{warning}</p> : null}
      </div>
      {confirming ? (
        <div className="confirm" role="group" aria-label="Confirm delete">
          <button type="button" className="danger" disabled={busy} onClick={remove}>
            {busy ? 'Deleting…' : `Delete ${name}`}
          </button>
          <button type="button" ref={cancelRef} disabled={busy} onClick={() => step(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" ref={startRef} onClick={() => step(true)}>
          Delete party…
        </button>
      )}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </details>
  )
}
