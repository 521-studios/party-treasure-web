import { useEffect, useRef, useState } from 'react'
import { errorMessage, expectShape } from '../api/errors.js'
import { party } from '../api/party.js'
import { startPolling, POLL_MS } from '../poll.js'
import { salePercentBody, polledField } from '../treasure.js'

// The party's sale and coin rules, inline (no Settings page or link). Players read them; the
// GM edits in place and each change saves as it's made: the percent when the field
// is left or Enter is pressed, where proceeds go on pick. A 409 means another edit
// landed first, so the server's settings are reloaded over the GM's change.
export default function PartyRules({ gameID, isGM, onSettings }) {
  const [settings, setSettings] = useState(null)
  const [pct, setPct] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const shownPct = useRef(null) // the saved percent the field last showed
  const seq = useRef(0) // a load lands only if nothing (a newer load or a save) started since
  const loadFailed = 'Could not load the party rules'
  const showPct = (v) => {
    shownPct.current = String(v)
    setPct(shownPct.current)
  }

  // Polled too: the coin rule decides which payments the API accepts, so a GM's
  // change must reach every open page. A percent the GM is mid-typing is kept.
  const load = () => {
    const n = ++seq.current
    return party
      .getSettings(gameID)
      .then((s) => {
        if (n !== seq.current) return
        const got = expectShape(s, 'object', 'the party settings')
        const next = String(got.default_sale_percent)
        setSettings(got)
        onSettings?.(got)
        // Read the ref now: the updater runs after the next line has moved it on,
        // which left the field blank on first load. (7ole)
        const shown = shownPct.current
        setPct((p) => polledField(p, shown, next))
        shownPct.current = next
        setError((e) => (e?.startsWith(loadFailed) ? null : e))
      })
      // A failed poll keeps the rules on screen; only a first load failing is shown.
      .catch((e) => n === seq.current && shownPct.current === null && setError(`${loadFailed}: ${errorMessage(e)}`))
  }

  useEffect(() => {
    setSettings(null)
    setError(null)
    shownPct.current = null
    load()
    return startPolling(load, POLL_MS)
  }, [gameID]) // eslint-disable-line react-hooks/exhaustive-deps

  // The heading shows only with something under it: nothing while loading. (jy5h)
  const titled = (body) => (
    <section className="rules">
      <h2>Party rules</h2>
      {body}
    </section>
  )
  if (!settings) return error ? titled(<p className="error" role="alert">{error}</p>) : null

  const save = (body) => {
    setSaving(true)
    setError(null)
    seq.current++ // a poll already in flight may predate this save: drop it
    party
      .updateSettings(gameID, body)
      .then((s) => {
        seq.current++
        const got = expectShape(s, 'object', 'the party settings')
        setSettings(got)
        onSettings?.(got)
        showPct(got.default_sale_percent)
      })
      .catch((e) => {
        if (e?.status === 409) {
          setError('Someone else changed the party rules first; showing theirs. Make your change again if you still want it.')
          showPct(settings.default_sale_percent)
          load()
        } else {
          setError(`Not saved: ${errorMessage(e)}`)
          showPct(settings.default_sale_percent)
        }
      })
      .finally(() => setSaving(false))
  }
  const commitPct = () => {
    const { body, error: bad } = salePercentBody(pct, settings.default_sale_percent)
    if (bad) {
      setError(bad)
      showPct(settings.default_sale_percent)
      return
    }
    if (body) save(body)
  }

  const proceedsText = settings.sale_proceeds === 'pool' ? 'the party pool' : "the item's owner"
  const exact = settings.coin_rule === 'exact'
  if (!isGM) {
    return titled(
      <p className="party-rules muted">
        Items sell for {settings.default_sale_percent}% of their price (pure treasure at full price); the coins go to{' '}
        {proceedsText}. {exact ? 'Trades need exact change: each coin type on its own.' : 'Trades make change: any coins of enough value pay.'}
      </p>
    )
  }
  return titled(
    <div className="party-rules">
      {/* Three labelled fields, not one sentence. (7ole) */}
      <label>
        Sale price
        <span>
          <input
            type="number"
            min="0"
            max="100"
            className="pct"
            aria-label="default sale percent"
            value={pct}
            disabled={saving}
            onChange={(e) => setPct(e.target.value)}
            onBlur={commitPct}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                commitPct()
              }
            }}
          />{' '}
          % of price
        </span>
      </label>
      <label>
        Sale coins go to
        <select
          aria-label="sale proceeds"
          value={settings.sale_proceeds}
          disabled={saving}
          onChange={(e) => save({ sale_proceeds: e.target.value })}
        >
          <option value="owner">the item's owner</option>
          <option value="pool">the party pool</option>
        </select>
      </label>
      <label>
        Trades
        <select
          aria-label="coin rule"
          value={settings.coin_rule || 'fungible'}
          disabled={saving}
          onChange={(e) => save({ coin_rule: e.target.value })}
        >
          <option value="fungible">make change</option>
          <option value="exact">exact change only</option>
        </select>
      </label>
      {saving ? <span className="muted"> saving…</span> : null}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
