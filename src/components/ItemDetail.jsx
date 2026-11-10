import { useEffect, useState } from 'react'
import { ItemCard } from '@521studios/pfsrd2-display'
import { errorMessage } from '../api/errors.js'
import { pfsrd2 } from '../api/pfsrd2.js'
import { isHidden, refSource, formatCurrency, cpToCoins } from '../treasure.js'

// The opened item's detail: the library ItemCard for a catalog or derived item, the
// masked card (label only) when the identity is withheld, or name + value for
// freeform loot. A hidden item is never fetched — refSource fails closed for players.
export default function ItemDetail({ item, isGM }) {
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
      .then((e) => {
        if (!alive) return
        if (e && typeof e === 'object') setEntry(e)
        else setError('empty response from the item lookup') // 200 with no JSON body
      })
      .catch((e) => alive && setError(errorMessage(e)))
    return () => {
      alive = false
    }
  }, [src.kind, src.gameId])

  if (src.kind === 'hidden') {
    // ponytail: data={{}} until pfsrd2-display ghfy lets masked render without data.
    return <ItemCard data={{}} masked maskLabel={item.mask_label || item.name} />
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
      {isGM && isHidden(item) ? (
        <p className="muted mask-note">Players see: {item.mask_label || 'Unidentified Item'}</p>
      ) : null}
      {error ? <p className="error" role="alert">Could not load item: {error}</p> : null}
      {!data && !error ? <p className="muted">Loading item…</p> : null}
      {data ? <ItemCard data={data} /> : null}
    </>
  )
}
