import { useEffect, useState } from 'react'
import { ItemCard, itemPriceCp } from '@521studios/pfsrd2-display'
import { errorMessage, expectItem, expectShape } from '../api/errors.js'
import { party } from '../api/party.js'
import { pfsrd2 } from '../api/pfsrd2.js'
import { isHidden, refSource, formatCurrency, cpToCoins, saleOfferCp, coinField } from '../treasure.js'
import { ulid } from '../ulid.js'

// The opened item's detail: the library ItemCard for a catalog or derived item, the
// masked card (label only) when the identity is withheld, or name + value for
// freeform loot. A hidden item is never fetched — refSource fails closed for players.
// A GM also gets the sale controls.
export default function ItemDetail({ item, isGM, gameID, onItemChange, onSold }) {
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

  const data = src.kind === 'json' ? src.data : entry
  const sale = isGM ? (
    <SaleControls
      item={item}
      gameID={gameID}
      offerCp={saleOfferCp(item, data ? itemPriceCp(data) : null)}
      onItemChange={onItemChange}
      onSold={onSold}
    />
  ) : null

  if (src.kind === 'none') {
    return (
      <>
        {sale}
        <p className="muted">No details recorded for this item.</p>
      </>
    )
  }

  if (src.kind === 'custom') {
    const cp = src.data.value_cp
    return (
      <>
        {sale}
        <div className="item-detail-custom">
          <strong>{src.data.name || item.name}</strong>
          {cp ? <span className="muted"> · {formatCurrency(cpToCoins(cp))}</span> : null}
        </div>
      </>
    )
  }

  return (
    <>
      {isGM && isHidden(item) ? <IdentifyControl item={item} gameID={gameID} onItemChange={onItemChange} /> : null}
      {sale}
      {error ? <p className="error" role="alert">Could not load item: {error}</p> : null}
      {!data && !error ? <p className="muted">Loading item…</p> : null}
      {data ? <ItemCard data={data} /> : null}
    </>
  )
}

// GM only: the for-sale flag and sale percent save as soon as they change (no Save
// button); the PATCH returns the full item, which replaces this one in the list.
// Pure treasure always sells at 100%, so its percent is locked.
function SaleControls({ item, gameID, offerCp, onItemChange, onSold }) {
  const [pct, setPct] = useState(String(item.sale_percent))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [selling, setSelling] = useState(false)
  const pure = item.sale_class === 'pure_treasure'

  useEffect(() => setPct(String(item.sale_percent)), [item.sale_percent])

  const save = (body) => {
    setBusy(true)
    setError(null)
    party
      .updateItem(gameID, item.id, body)
      .then((res) => onItemChange(expectItem(res, item.id, 'the item update')))
      .catch((e) => {
        setError(errorMessage(e))
        setPct(String(item.sale_percent)) // show what is actually saved
      })
      .finally(() => setBusy(false))
  }

  const commitPct = () => {
    const n = coinField(pct)
    if (pct.trim() === '' || n === null) {
      setError('Sale percent must be a whole number, 0 or more.')
      setPct(String(item.sale_percent))
      return
    }
    if (n !== item.sale_percent) save({ sale_percent: n })
  }

  return (
    <div className="sale-controls">
      <label>
        <input
          type="checkbox"
          checked={!!item.for_sale}
          disabled={busy}
          onChange={(e) => save({ for_sale: e.target.checked })}
        />{' '}
        For sale
      </label>
      <label title={pure ? 'Pure treasure always sells at 100%' : undefined}>
        Sells at{' '}
        <input
          type="number"
          min="0"
          step="1"
          className="pct"
          value={pure ? '100' : pct}
          disabled={busy || pure}
          onChange={(e) => setPct(e.target.value)}
          onBlur={commitPct}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
        %
      </label>
      {selling ? null : (
        <button onClick={() => setSelling(true)} disabled={busy}>
          Sell…
        </button>
      )}
      {error ? (
        <span className="error" role="alert">
          {' '}
          Could not save: {error}
        </span>
      ) : null}
      {selling ? (
        // Keyed by the offer so the prefill catches up when the entry price loads or
        // the percent changes. A fresh form is a fresh sale attempt (new client_ulid).
        <SellForm
          key={offerCp ?? 'none'}
          item={item}
          gameID={gameID}
          offerCp={offerCp}
          onSold={onSold}
          onCancel={() => setSelling(false)}
        />
      ) : null}
    </div>
  )
}

const SELL_DENOMS = ['gp', 'sp', 'cp']

// The GM confirms (or edits) the prefilled price. One client_ulid per form: a retry
// after a failure reuses it, so a sale whose response was lost replays instead of
// paying the owner twice.
function SellForm({ item, gameID, offerCp, onSold, onCancel }) {
  const [clientUlid] = useState(ulid)
  const [coins, setCoins] = useState(() => {
    const c = cpToCoins(offerCp ?? 0)
    return { gp: String(c.gp), sp: String(c.sp), cp: String(c.cp) }
  })
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const submit = (e) => {
    e.preventDefault()
    const parsed = Object.fromEntries(SELL_DENOMS.map((d) => [d, coinField(coins[d])]))
    if (Object.values(parsed).some((v) => v === null)) {
      setError('Coin amounts must be whole numbers, 0 or more.')
      return
    }
    setBusy(true)
    setError(null)
    const body = { client_ulid: clientUlid, coins: parsed }
    if (note.trim()) body.note = note.trim()
    party
      .sellItem(gameID, item.id, body)
      .then((res) => onSold(expectItem(expectShape(res, 'object', 'the sale').item, item.id, 'the sale')))
      .catch((err) => {
        setError(errorMessage(err))
        setBusy(false)
      })
  }

  return (
    <form className="sell-form" onSubmit={submit}>
      {offerCp == null ? <p className="muted">No list price for this item; enter the sale amount.</p> : null}
      {SELL_DENOMS.map((d) => (
        <label key={d}>
          <input
            type="number"
            min="0"
            step="1"
            className="coin"
            value={coins[d]}
            disabled={busy}
            onChange={(e) => setCoins((c) => ({ ...c, [d]: e.target.value }))}
          />{' '}
          {d}
        </label>
      ))}
      <input
        type="text"
        placeholder="Note (optional)"
        value={note}
        disabled={busy}
        onChange={(e) => setNote(e.target.value)}
      />
      <button type="submit" disabled={busy}>
        {busy ? 'Selling…' : 'Confirm sale'}
      </button>
      <button type="button" onClick={onCancel} disabled={busy}>
        Cancel
      </button>
      <p className="muted">The coins go to whoever holds the item: the party pool for pool loot.</p>
      {error ? (
        <p className="error" role="alert">
          Could not sell: {error}
        </p>
      ) : null}
    </form>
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
      .then((res) => onItemChange(expectItem(res, item.id, 'the item update')))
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
