import { useEffect, useState } from 'react'
import { errorMessage, expectShape } from '../api/errors.js'
import { party } from '../api/party.js'
import { salePercentBody } from '../treasure.js'

// The party's sale and coin rules, inline (no Settings page or link). Players read them; the
// GM edits in place and each change saves as it's made: the percent when the field
// is left or Enter is pressed, where proceeds go on pick. A 409 means another edit
// landed first, so the server's settings are reloaded over the GM's change.
export default function PartyRules({ gameID, isGM, onSettings }) {
  const [settings, setSettings] = useState(null)
  const [pct, setPct] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const load = () =>
    party
      .getSettings(gameID)
      .then((s) => {
        const got = expectShape(s, 'object', 'the party settings')
        setSettings(got)
        onSettings?.(got)
        setPct(String(got.default_sale_percent))
      })
      .catch((e) => setError(`Could not load the sale rules: ${errorMessage(e)}`))

  useEffect(() => {
    setSettings(null)
    setError(null)
    load()
  }, [gameID]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!settings) return error ? <p className="error" role="alert">{error}</p> : null

  const save = (body) => {
    setSaving(true)
    setError(null)
    party
      .updateSettings(gameID, body)
      .then((s) => {
        const got = expectShape(s, 'object', 'the party settings')
        setSettings(got)
        onSettings?.(got)
        setPct(String(got.default_sale_percent))
      })
      .catch((e) => {
        if (e?.status === 409) {
          setError('Someone else changed the sale rules first; showing theirs. Make your change again if you still want it.')
          setPct(String(settings.default_sale_percent))
          load()
        } else {
          setError(`Not saved: ${errorMessage(e)}`)
          setPct(String(settings.default_sale_percent))
        }
      })
      .finally(() => setSaving(false))
  }
  const commitPct = () => {
    const { body, error: bad } = salePercentBody(pct, settings.default_sale_percent)
    if (bad) {
      setError(bad)
      setPct(String(settings.default_sale_percent))
      return
    }
    if (body) save(body)
  }

  const proceedsText = settings.sale_proceeds === 'pool' ? 'the party pool' : "the item's owner"
  const exact = settings.coin_rule === 'exact'
  if (!isGM) {
    return (
      <p className="party-rules muted">
        Items sell for {settings.default_sale_percent}% of their price (pure treasure at full price); the coins go to{' '}
        {proceedsText}. {exact ? 'Pay in exact change: each coin type on its own.' : 'Coins make change: any coins of enough value pay.'}
      </p>
    )
  }
  return (
    <div className="party-rules">
      <label>
        New items sell for{' '}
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
        />
        %
      </label>{' '}
      <label>
        and the coins go to{' '}
        <select
          aria-label="sale proceeds"
          value={settings.sale_proceeds}
          disabled={saving}
          onChange={(e) => save({ sale_proceeds: e.target.value })}
        >
          <option value="owner">the item's owner</option>
          <option value="pool">the party pool</option>
        </select>
      </label>{' '}
      <label>
        · Payments{' '}
        <select
          aria-label="coin rule"
          value={settings.coin_rule || 'fungible'}
          disabled={saving}
          onChange={(e) => save({ coin_rule: e.target.value })}
        >
          <option value="fungible">make change (any coins of enough value)</option>
          <option value="exact">need exact change (each coin type on its own)</option>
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
