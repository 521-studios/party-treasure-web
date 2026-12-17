import { useEffect, useState } from 'react'
import { errorMessage } from '../api/errors.js'
import { party } from '../api/party.js'
import { capitalised } from '../parties.js'

// A link into Let's Roll whose move didn't finish leaves the party frozen (every
// change answers 409). The GM finishes it here by re-sending the link. (5id2)
export default function FinishLink({ gameID, onFinished }) {
  const [game, setGame] = useState(null) // the Let's Roll game, while a link is unfinished
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    setGame(null)
    setError(null)
    party
      .getParty(gameID)
      .then((p) => alive && setGame(p?.relinking ? p.lets_roll_game_id : null))
      .catch(() => {}) // a failed check hides the panel; a frozen write still says to retry
    return () => {
      alive = false
    }
  }, [gameID])

  if (!game) return null
  const finish = () => {
    setBusy(true)
    setError(null)
    party
      .adopt(gameID, { game_id: game })
      .then(() => {
        setGame(null)
        onFinished()
      })
      .catch((e) => setError(capitalised(errorMessage(e))))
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
