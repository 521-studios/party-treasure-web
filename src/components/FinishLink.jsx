import { useEffect, useState } from 'react'
import { errorMessage } from '../api/errors.js'
import { party } from '../api/party.js'
import { unfinishedLink, finishError } from '../parties.js'

// A link into Let's Roll whose move didn't finish leaves the party frozen (every
// change answers 409). The GM finishes it here by re-sending the link; onFrozen
// tells the view, which hides the tools that would only fail meanwhile. (5id2)
// Players mount it too, for onFrozen only: they see no panel. (4hio)
export default function FinishLink({ gameID, isGM, onFinished, onFrozen }) {
  const [game, setGame] = useState(null) // the Let's Roll game, while a link is unfinished
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    setGame(null)
    setError(null)
    party
      .getParty(gameID)
      .then((p) => alive && setGame(unfinishedLink(p)))
      // A failed check shows no panel: the treasure's own load reports a broken API,
      // and reloading the page checks again.
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [gameID])
  useEffect(() => onFrozen(!!game), [game]) // not onFrozen: the view passes a state setter

  if (!game || !isGM) return null
  const finish = () => {
    setBusy(true)
    setError(null)
    party
      .adopt(gameID, { game_id: game })
      .then(() => {
        setGame(null)
        onFinished()
      })
      .catch((e) => setError(finishError(e, errorMessage(e))))
      .finally(() => setBusy(false))
  }
  return (
    <div className="finish-link">
      <p className="warn" role="status">
        Moving this party into Let’s Roll didn’t finish, so its treasure can’t change yet.
      </p>
      <button type="button" disabled={busy} onClick={finish}>
        Finish linking
      </button>
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
