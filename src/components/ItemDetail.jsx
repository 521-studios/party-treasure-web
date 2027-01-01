import { useEffect, useState } from 'react'
import { ItemCard, itemPriceCp } from '@521studios/pfsrd2-display'
import { errorMessage, expectItem, expectShape } from '../api/errors.js'
import { party } from '../api/party.js'
import { pfsrd2 } from '../api/pfsrd2.js'
import { isHidden, ownerOptions, refSource, variantIndex, formatCurrency, cpToCoins, saleOfferCp, worthText, coinField } from '../treasure.js'
import { ulid } from '../ulid.js'

// The opened item's detail: the library ItemCard for a catalog or derived item, the
// masked card (label only) when the identity is withheld, or name + value for
// freeform loot. A hidden item is never fetched — refSource fails closed for players.
// A GM also gets the sale controls.
export default function ItemDetail({ item, isGM, gameID, chars, onItemChange, onSold, onRefresh }) {
  const src = refSource(item, isGM)
  const [entry, setEntry] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (src.kind !== 'fetch') return
    let alive = true
    setEntry(null)
    setError(null)
    pfsrd2
      .entryFull(src.id, { first: true })
      .then((e) => alive && setEntry(expectShape(e, 'object', 'the item lookup')))
      .catch((e) => alive && setError(errorMessage(e)))
    return () => {
      alive = false
    }
  }, [src.kind, src.id])

  if (src.kind === 'hidden') {
    return <ItemCard masked maskLabel={item.mask_label || item.name} />
  }

  const data = src.kind === 'json' ? src.data : entry
  const entryCp = data ? itemPriceCp(data, item.variant || -1) : null
  // Why there's no prefill: still loading, the lookup failed, or no fixed price.
  const priceStatus =
    saleOfferCp(item, entryCp) != null ? 'ok' : src.kind === 'fetch' && !entry ? (error ? 'failed' : 'loading') : 'none'
  const sale = isGM && item.status !== 'sold' ? (
    <SaleControls
      item={item}
      gameID={gameID}
      chars={chars}
      entryCp={entryCp}
      priceStatus={priceStatus}
      onItemChange={onItemChange}
      onSold={onSold}
      onRefresh={onRefresh}
    />
  ) : null
  // Every masked kind (catalog, custom or none) needs a way out of masking.
  const identifyCtl = isGM && isHidden(item) ? <IdentifyControl item={item} gameID={gameID} onItemChange={onItemChange} /> : null

  // The card below prints the book's price, so say what this one is really worth.
  const worth = worthText(item)
  const worthLine = worth ? <p className="muted">Worth {worth}{item.qty > 1 ? ' each' : ''}, set when it was released.</p> : null

  if (src.kind === 'none') {
    return (
      <>
        {identifyCtl}
        {sale}
        {worthLine}
        <p className="muted">No details recorded for this item.</p>
      </>
    )
  }

  if (src.kind === 'custom') {
    const cp = src.data.value_cp
    return (
      <>
        {identifyCtl}
        {sale}
        {worthLine}
        <div className="item-detail-custom">
          <strong>{src.data.name || item.name}</strong>
          {cp && !worth ? <span className="muted"> · {formatCurrency(cpToCoins(cp))}</span> : null}
        </div>
      </>
    )
  }

  return (
    <>
      {identifyCtl}
      {sale}
      {worthLine}
      {error ? <p className="error" role="alert">Could not load item: {error}</p> : null}
      {!data && !error ? <p className="muted">Loading item…</p> : null}
      {data ? <VariantCard data={data} name={item.variant} /> : null}
    </>
  )
}

// The released version of a variant item (e.g. "Striking (Greater)"), read-only.
// A name the entry no longer has shows every version, with a note, rather than
// silently passing the base item off as the one released.
function VariantCard({ data, name }) {
  const idx = variantIndex(data, name)
  return (
    <>
      {name && idx < 0 ? (
        <p className="muted">Released as “{name}”, which this entry no longer lists; showing every version.</p>
      ) : null}
      <ItemCard data={data} variant={idx} />
    </>
  )
}

// GM only: the for-sale flag and sale percent save as soon as they change (no Save
// button); the PATCH returns the full item, which replaces this one in the list.
// Pure treasure always sells at 100%, so its percent is locked.
function SaleControls({ item, gameID, chars, entryCp, priceStatus, onItemChange, onSold, onRefresh }) {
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
        Held by{' '}
        <select value={item.owner} disabled={busy || selling} onChange={(e) => save({ owner: e.target.value })}>
          {ownerOptions(chars, item.owner).map((o) => (
            <option key={o.owner} value={o.owner}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          checked={!!item.for_sale}
          disabled={busy || selling}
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
          disabled={busy || pure || selling}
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
        <SellForm
          item={item}
          gameID={gameID}
          entryCp={entryCp}
          priceStatus={priceStatus}
          onSold={onSold}
          onRefresh={onRefresh}
          onCancel={() => setSelling(false)}
        />
      ) : null}
    </div>
  )
}

const SELL_DENOMS = ['gp', 'sp', 'cp']

const prefill = (cp) => {
  if (cp == null) return { gp: '', sp: '', cp: '' }
  const c = cpToCoins(cp)
  return { gp: String(c.gp), sp: String(c.sp), cp: String(c.cp) }
}

const PRICE_NOTES = {
  loading: 'Loading the list price…',
  failed: 'Could not load the list price; enter the sale amount.',
  none: 'No list price for this item; enter the sale amount.',
}

// The GM confirms (or edits) the prefilled price. One client_ulid per form, never
// remounted while open: a retry reuses it, so a sale whose response was lost
// replays instead of paying the owner twice. The sale controls above are locked
// while this is open, so the offer only changes when the entry price loads late.
// With more than one item, the GM may sell part: How many (all by default); the
// prefilled price is that many's own offer, and the API splits the part off as item
// <client_ulid>. (nwfu)
function SellForm({ item, gameID, entryCp, priceStatus, onSold, onRefresh, onCancel }) {
  const [clientUlid] = useState(ulid)
  const total = item.qty || 1
  const [count, setCount] = useState(String(total))
  const n = coinField(count)
  const offerCp = saleOfferCp({ ...item, qty: Math.min(n || total, total) }, entryCp)
  const [coins, setCoins] = useState(() => prefill(offerCp))
  const [touched, setTouched] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (!touched && offerCp != null) setCoins(prefill(offerCp))
  }, [offerCp]) // a late price or a new count fills the form, never over the GM's edits

  const submit = (e) => {
    e.preventDefault()
    // No prefill means blank fields; a sale is irreversible, so blank is not "0".
    if (SELL_DENOMS.every((d) => String(coins[d]).trim() === '')) {
      setError('Enter the sale amount (0 is allowed).')
      return
    }
    if (!n || n > total) {
      setError(`Sell between 1 and ${total}.`)
      return
    }
    const parsed = Object.fromEntries(SELL_DENOMS.map((d) => [d, coinField(coins[d])]))
    if (Object.values(parsed).some((v) => v === null)) {
      setError('Coin amounts must be whole numbers, 0 or more.')
      return
    }
    setBusy(true)
    setError(null)
    const body = { client_ulid: clientUlid, coins: parsed }
    if (n < total) body.qty = n // the sold part comes back as item <client_ulid>
    if (note.trim()) body.note = note.trim()
    party
      .sellItem(gameID, item.id, body)
      .then((res) => onSold(expectItem(expectShape(res, 'object', 'the sale').item, n < total ? clientUlid : item.id, 'the sale')))
      .catch((err) => {
        setError(errorMessage(err))
        setBusy(false)
        onRefresh() // the sale may have landed (409 already sold, or a bad 201 body): show the truth
      })
  }

  return (
    <form className="sell-form" onSubmit={submit}>
      {offerCp == null ? <p className="muted">{PRICE_NOTES[priceStatus]}</p> : null}
      {total > 1 ? (
        <label className="sell-count">
          How many{' '}
          <input
            type="number"
            min="1"
            max={total}
            className="coin"
            value={count}
            disabled={busy}
            onChange={(e) => setCount(e.target.value)}
          />{' '}
          of {total}
        </label>
      ) : null}
      {/* Price on its own labelled line, coin fields kept together (nwfu design). */}
      <span className="sell-price">
        Price
        {SELL_DENOMS.map((d) => (
          <label key={d}>
            <input
              type="number"
              min="0"
              step="1"
              className="coin"
              value={coins[d]}
              disabled={busy}
              onChange={(e) => {
                setTouched(true)
                setCoins((c) => ({ ...c, [d]: e.target.value }))
              }}
            />{' '}
            {d}
          </label>
        ))}
      </span>
      <input
        type="text"
        placeholder="Note (optional)"
        value={note}
        disabled={busy}
        onChange={(e) => setNote(e.target.value)}
      />
      <button type="submit" disabled={busy || priceStatus === 'loading'}>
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
