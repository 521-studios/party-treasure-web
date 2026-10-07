import { useEffect, useState } from 'react'
import { errorMessage } from '../api/errors.js'
import { party } from '../api/party.js'
import { itemLabel, formatCurrency } from '../treasure.js'

// The party pool: coin balances + held items. Both roles see this; a non-GM
// viewer's masked-unidentified items arrive with identity stripped (the API
// masks server-side), so we render exactly what we get — itemLabel falls back to
// the mask label. Resolving item refs to full stat blocks (ItemCard) is a later
// slice; for now a compact row per item.
export default function TreasureView({ gameID, isGM }) {
  const [data, setData] = useState(null) // null = loading
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    setData(null)
    setError(null)
    party
      .getTreasure(gameID)
      .then((d) => alive && setData(d))
      .catch((e) => alive && setError(errorMessage(e)))
    return () => {
      alive = false
    }
  }, [gameID])

  if (error) return <p className="error" role="alert">Could not load treasure: {error}</p>
  if (data === null) return <p className="muted">Loading treasure…</p>

  const items = data.items || []
  const pool = data.balances?.POOL

  return (
    <section className="treasure">
      <div className="balances">
        <strong>Pool:</strong> <span>{formatCurrency(pool)}</span>
      </div>

      {items.length === 0 ? (
        <p className="empty">No treasure in the pool yet.</p>
      ) : (
        <ul className="item-list">
          {items.map((it) => {
            const label = itemLabel(it)
            return (
              <li key={it.id} className={label.isMasked ? 'item-row masked' : 'item-row'}>
                <span className="name">{label.text}</span>
                {it.qty > 1 ? <span className="muted">×{it.qty}</span> : null}
                <span className="meta">
                  {it.status}
                  {isGM && it.sale_class ? ` · ${it.sale_class}` : ''}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
