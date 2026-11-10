import { useEffect, useState } from 'react'
import { ItemCard } from '@521studios/pfsrd2-display'
import { errorMessage, expectShape } from '../api/errors.js'
import { party } from '../api/party.js'
import { pfsrd2 } from '../api/pfsrd2.js'
import { isHidden, refSource, formatCurrency, cpToCoins } from '../treasure.js'

// The opened item's detail: the library ItemCard for a catalog or derived item, the
// masked card (label only) when the identity is withheld, or name + value for
// freeform loot. A hidden item is never fetched — refSource fails closed for players.
export default function ItemDetail({ item, isGM, gameID, onItemChange }) {
  const src = refSource(item, isGM)
  const [entry, setEntry] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (src.kind !== 'fetch') return
    let alive = true
    setEntry(null)
    setError(null)
    pfsrd2
      .entryFull(src.gameId)
      .then((e) => alive && setEntry(expectShape(e, 'object', 'the item lookup')))
      .catch((e) => alive && setError(errorMessage(e)))
    return () => {
      alive = false
    }
  }, [src.kind, src.gameId])

  if (src.kind === 'hidden') {
    return <ItemCard masked maskLabel={item.mask_label || item.name} />
  }

  if (src.kind === 'none') return <p className="muted">No details recorded for this item.</p>

  if (src.kind === 'custom') {
    const cp = src.data.value_cp
    return (
      <div className="item-detail-custom">
        <strong>{src.data.name || item.name}</strong>
        {cp ? <span className="muted"> · {formatCurrency(cpToCoins(cp))}</span> : null}
      </div>
    )
  }

  const data = src.kind === 'json' ? src.data : entry
  return (
    <>
      {isGM && isHidden(item) ? <IdentifyControl item={item} gameID={gameID} onItemChange={onItemChange} /> : null}
      {error ? <p className="error" role="alert">Could not load item: {error}</p> : null}
      {!data && !error ? <p className="muted">Loading item…</p> : null}
      {data ? <ItemCard data={data} /> : null}
    </>
  )
}

// GM only: players see the mask label until the GM identifies the item. The PATCH
// returns the full item, which replaces this one in the list.
function IdentifyControl({ item, gameID, onItemChange }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const identify = () => {
    setBusy(true)
    setError(null)
    party
      .updateItem(gameID, item.id, { identified: true })
      .then((res) => {
        const updated = expectShape(res, 'object', 'the item update')
        if (updated.id !== item.id) throw new Error('the item update returned a different item')
        onItemChange(updated)
      })
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setBusy(false))
  }

  return (
    <p className="muted mask-note">
      Players see: {item.mask_label || 'Unidentified Item'}
      {item.identify_dc != null ? ` (identify DC ${item.identify_dc})` : ''}{' '}
      <button onClick={identify} disabled={busy}>
        {busy ? 'Identifying…' : 'Identify'}
      </button>
      {error ? (
        <span className="error" role="alert">
          {' '}
          Could not identify: {error}
        </span>
      ) : null}
    </p>
  )
}
