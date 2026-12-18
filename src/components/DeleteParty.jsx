import { useState } from 'react'
import { errorMessage } from '../api/errors.js'
import { party } from '../api/party.js'
import { deleteWarning, players } from '../parties.js'

// A stub's GM deletes the party (5c66). It disappears for everyone at once, and the
// GM can restore it for 30 days from Recently deleted; then it's erased. Two steps:
// open the panel, then confirm with the party's name on the button.
export default function DeleteParty({ gameID, name, chars, onDeleted }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const who = players(chars)
  const warning = deleteWarning(who)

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
      {confirming ? (
        <div className="confirm" role="group" aria-label="Confirm delete">
          {warning ? (
            <p className="warn" role="status">
              {warning}
            </p>
          ) : null}
          <button type="button" className="danger" disabled={busy} onClick={remove}>
            {busy ? 'Deleting…' : `Delete ${name}`}
          </button>{' '}
          <button type="button" className="link" disabled={busy} onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setConfirming(true)}>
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
