import { useEffect, useState } from 'react'
import { ItemSearch, entryKey } from '@521studios/pfsrd2-display'
import { errorMessage, expectRelease } from '../api/errors.js'
import { party } from '../api/party.js'
import { pfsrd2 } from '../api/pfsrd2.js'
import { MOVE_DENOMS, MAX_RELEASE_ITEMS, blankLine, releaseBody, isStaleRelease, formatCurrency, entryFields, noItem, patchLine } from '../treasure.js'
import { ulid } from '../ulid.js'

const blankCoins = () => ({ pp: '', gp: '', sp: '', cp: '' })

// GM only: hand loot to the party (POST /releases). Catalog items come from the
// library ItemSearch; anything else is a custom item (name + gp). Everything lands
// in the pool. One client_ulid per attempt, kept on retry (even an edited one) so a
// lost response replays instead of adding the loot twice; fresh after success.
// onReleased gets the created items so the view can open the first one.
export default function AddTreasure({ gameID, onReleased, onRefresh }) {
  const [lines, setLines] = useState([])
  const [coins, setCoins] = useState(blankCoins)
  const [clientUlid, setClientUlid] = useState(ulid)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)

  const setLine = (id, fields) => {
    setLines((ls) => patchLine(ls, id, fields))
    setError(null) // it was about the lines as they were ("still looking it up")
  }
  const removeLine = (i) => setLines((ls) => ls.filter((_, j) => j !== i))

  const submit = (e) => {
    e.preventDefault()
    const { body, error: bad } = releaseBody({ lines, coins }, clientUlid)
    if (bad) {
      setError(bad)
      return
    }
    setBusy(true)
    setError(null)
    setResult(null)
    party
      .createRelease(gameID, body)
      .then((res) => {
        const out = expectRelease(res)
        const stale = isStaleRelease(body, out)
        setResult({ out, stale })
        if (!stale) {
          setLines([])
          setCoins(blankCoins())
        }
        setClientUlid(ulid())
        onReleased(out.items || [])
      })
      .catch((err) => {
        setError(errorMessage(err))
        onRefresh() // it may have landed even on an error: show the server's state
      })
      .finally(() => setBusy(false))
  }

  return (
    <form className="add-treasure" onSubmit={submit}>
      {lines.map((l, i) => (
        <IntakeLine key={l.id} line={l} disabled={busy} onChange={(f) => setLine(l.id, f)} onRemove={() => removeLine(i)} />
      ))}
      {lines.length < MAX_RELEASE_ITEMS ? (
        <button type="button" className="link" disabled={busy} onClick={() => setLines((ls) => [...ls, { ...blankLine(), id: ulid() }])}>
          + item
        </button>
      ) : null}
      <div className="coins">
        {MOVE_DENOMS.map((d) => (
          <label key={d}>
            <input
              type="number"
              step="1"
              min="0"
              className="coin"
              value={coins[d]}
              disabled={busy}
              onChange={(e) => setCoins((c) => ({ ...c, [d]: e.target.value }))}
            />{' '}
            {d}
          </label>
        ))}
      </div>
      <button type="submit" disabled={busy}>
        {busy ? 'Adding…' : 'Add to party pool'}
      </button>
      {error ? (
        <p className="error" role="alert">
          Could not add treasure: {error}
        </p>
      ) : null}
      {result?.stale ? (
        <p className="error" role="alert">
          An earlier attempt had already gone through, as shown below; your edits were not applied. Press Add again
          to add the edited treasure as a new release.
        </p>
      ) : null}
      {result ? (
        <p className="muted" role="status">
          Added {result.out.items?.length || 0} item(s) and {formatCurrency(result.out.ledger?.coins)} to the pool.
        </p>
      ) : null}
    </form>
  )
}

export function IntakeLine({ line, disabled, onChange, onRemove }) {
  const id = entryKey(line.ref)
  useEffect(() => {
    if (!id) return
    let alive = true
    // A failed lookup leaves no picker: the item releases as the base, and the line says so.
    pfsrd2
      .entryFull(id, { first: true })
      .then((e) => alive && onChange(entryFields(e)))
      .catch(() => alive && onChange({ variants: [], failed: true }))
    return () => {
      alive = false
    }
  }, [id]) // not onChange: it's a fresh closure every render, and only the item matters
  const remove = (
    <button type="button" className="link" disabled={disabled} onClick={onRemove}>
      remove
    </button>
  )
  if (!line.ref) {
    return (
      <div className="intake-line">
        {/* Above the search, not beside it: results grow the search box, and the
            links must stay at the row's top, inside the form, at any width. (8lde) */}
        <div className="intake-actions">
          <button type="button" className="link" disabled={disabled} onClick={() => onChange({ ref: { json: {} }, name: '' })}>
            custom item
          </button>
          {remove}
        </div>
        <div className="item-search">
          <ItemSearch
            search={pfsrd2.suggestItems}
            suggestTraits={pfsrd2.suggestItemTraits}
            loadFacets={pfsrd2.loadItemFacets}
            levelFilter
            onSelect={(it) => onChange({ ref: { entry_id: it.entry_id, game_id: it.game_id }, name: it.name || '', variant: '', variants: null })}
            placeholder="search an item…"
          />
        </div>
      </div>
    )
  }
  const custom = !id
  return (
    <div className="intake-line">
      {custom ? (
        <>
          <input
            aria-label="custom item name"
            placeholder="custom item name"
            value={line.name}
            disabled={disabled}
            onChange={(e) => onChange({ name: e.target.value })}
          />
          <label>
            <input
              className="coin"
              aria-label="value (gp)"
              value={line.value_gp}
              disabled={disabled}
              onChange={(e) => onChange({ value_gp: e.target.value })}
            />{' '}
            gp
          </label>
        </>
      ) : (
        <>
          <span className="name">{line.name || id}</span>
          {line.variants?.length > 1 ? (
            <select aria-label="version" value={line.variant} disabled={disabled} onChange={(e) => onChange({ variant: e.target.value })}>
              <option value="">Pick a version…</option>
              {line.variants.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          ) : null}
        </>
      )}
      <label>
        ×
        <input
          type="number"
          min="1"
          className="coin"
          aria-label="qty"
          value={line.qty}
          disabled={disabled}
          onInput={() => onChange({ typed: true })} // not in onChange: React skips it for a 1 typed over the 1
          onChange={(e) => onChange({ qty: e.target.value })}
        />
      </label>
      <select
        aria-label="sale class"
        value={line.sale_class}
        disabled={disabled}
        onChange={(e) => onChange({ sale_class: e.target.value })}
      >
        <option value="normal">sells at the party rate</option>
        <option value="pure_treasure">pure treasure (full price)</option>
      </select>
      <span className="mask">
      <label>
        <input type="checkbox" checked={line.masked} disabled={disabled} onChange={(e) => onChange({ masked: e.target.checked })} />{' '}
        masked
      </label>
      {line.masked ? (
        <>
          <input
            placeholder="what players see"
            aria-label="mask label"
            value={line.mask_label}
            disabled={disabled}
            onChange={(e) => onChange({ mask_label: e.target.value })}
          />
          <input
            type="number"
            min="0"
            className="coin"
            placeholder="DC"
            aria-label="identify DC"
            value={line.identify_dc}
            disabled={disabled}
            onChange={(e) => onChange({ identify_dc: e.target.value })}
          />
        </>
      ) : null}
      </span>
      <button type="button" className="link" disabled={disabled} onClick={() => onChange(noItem)}>
        change
      </button>
      {remove}
      {line.failed ? (
        <span className="error" role="alert">
          Couldn’t look this item up. Check the quantity (single pieces), or change it and pick again.
        </span>
      ) : null}
    </div>
  )
}
