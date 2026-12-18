import { useEffect, useState } from 'react'
import { errorMessage, expectShape } from '../api/errors.js'
import { party } from '../api/party.js'
import { erasedOn } from '../parties.js'

// The GM's deleted parties that can still be restored (5c66), each with the day it's
// erased. Hidden when there are none. onRestored(party) lists and opens it.
export default function RecentlyDeleted({ onRestored }) {
  const [list, setList] = useState([])
  const [busy, setBusy] = useState(null) // the id being restored
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    party
      .listDeletedParties()
      .then((l) => alive && setList(expectShape(l, 'array', 'your deleted parties')))
      .catch((e) => alive && setError(`Could not load your deleted parties (${errorMessage(e)}).`))
    return () => {
      alive = false
    }
  }, [])

  const restore = (p) => {
    setBusy(p.id)
    setError(null)
    party
      .restoreParty(p.id)
      .then((got) => {
        setList((l) => l.filter((x) => x.id !== p.id))
        onRestored(expectShape(got, 'object', 'the restored party'))
      })
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setBusy(null))
  }

  if (!list.length && !error) return null
  return (
    <section className="recently-deleted">
      <h3>Recently deleted</h3>
      {list.length ? (
        <ul>
          {list.map((p) => (
            <li key={p.id}>
              {p.name} <span className="muted">({erasedOn(p.purge_at)})</span>{' '}
              <button type="button" disabled={busy !== null} onClick={() => restore(p)}>
                {busy === p.id ? 'Restoring…' : 'Restore'}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  )
}
