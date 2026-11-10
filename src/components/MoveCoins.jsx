import { useState } from 'react'
import { errorMessage, expectShape } from '../api/errors.js'
import { party } from '../api/party.js'
import { POOL, MOVE_DENOMS, moveBody, allocationRows, formatCurrency, isStaleReplay } from '../treasure.js'
import { ulid } from '../ulid.js'

const KINDS = [
  ['split', 'Split among characters'],
  ['assign', 'Give to a character'],
  ['adjust', 'Correct a balance'],
]
const blank = () => ({ pp: '', gp: '', sp: '', cp: '' })

// GM only: move pool coins. The server does the math and returns the allocations,
// which are shown as-is; balances then refetch (onRefresh), so nothing here
// predicts a split. One client_ulid per attempt, reused on retry so a lost
// response replays instead of moving the money twice; a fresh one after success.
// An edited retry keeps the id too (a new id could move the money twice); if the
// server answers with the earlier move, the result says the edits weren't applied.
export default function MoveCoins({ gameID, chars, onRefresh }) {
  const [kind, setKind] = useState('split')
  const [coins, setCoins] = useState(blank)
  const [among, setAmong] = useState(null) // null = every character
  const [to, setTo] = useState('')
  const [owner, setOwner] = useState(POOL)
  const [note, setNote] = useState('')
  const [clientUlid, setClientUlid] = useState(ulid)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)

  const selected = among ?? chars.map((c) => c.owner)
  const toggle = (o) => setAmong(selected.includes(o) ? selected.filter((x) => x !== o) : [...selected, o])

  const submit = (e) => {
    e.preventDefault()
    const { body, error: bad } = moveBody({ kind, coins, to, among: selected, owner, note }, clientUlid)
    if (bad) {
      setError(bad)
      return
    }
    setBusy(true)
    setError(null)
    setResult(null)
    party
      .createLedger(gameID, body)
      .then((res) => {
        const entry = expectShape(res, 'object', 'the coin move')
        const stale = isStaleReplay(body, entry)
        setResult({ entry, stale })
        if (!stale) {
          setCoins(blank())
          setNote('')
        }
        setClientUlid(ulid())
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => {
        setBusy(false)
        onRefresh() // the move may have landed even on an error: show the server's balances
      })
  }

  const needsChars = kind !== 'adjust' && chars.length === 0
  return (
    <form className="move-coins" onSubmit={submit}>
      <h2>Move coins</h2>
      <select value={kind} disabled={busy} onChange={(e) => setKind(e.target.value)}>
        {KINDS.map(([k, label]) => (
          <option key={k} value={k}>
            {label}
          </option>
        ))}
      </select>
      <div className="coins">
        {MOVE_DENOMS.map((d) => (
          <label key={d}>
            <input
              type="number"
              step="1"
              min={kind === 'adjust' ? undefined : '0'}
              className="coin"
              value={coins[d]}
              disabled={busy}
              onChange={(e) => setCoins((c) => ({ ...c, [d]: e.target.value }))}
            />{' '}
            {d}
          </label>
        ))}
      </div>
      {needsChars ? <p className="muted">No characters on the roster to move coins to.</p> : null}
      {kind === 'split' && !needsChars ? (
        <fieldset className="among" disabled={busy}>
          <legend>Among</legend>
          {chars.map((c) => (
            <label key={c.owner}>
              <input type="checkbox" checked={selected.includes(c.owner)} onChange={() => toggle(c.owner)} /> {c.name}
            </label>
          ))}
        </fieldset>
      ) : null}
      {kind === 'assign' && !needsChars ? (
        <select value={to} disabled={busy} onChange={(e) => setTo(e.target.value)}>
          <option value="">To…</option>
          {chars.map((c) => (
            <option key={c.owner} value={c.owner}>
              {c.name}
            </option>
          ))}
        </select>
      ) : null}
      {kind === 'adjust' ? (
        <select value={owner} disabled={busy} onChange={(e) => setOwner(e.target.value)}>
          <option value={POOL}>Party pool</option>
          {chars.map((c) => (
            <option key={c.owner} value={c.owner}>
              {c.name}
            </option>
          ))}
        </select>
      ) : null}
      <input type="text" placeholder="Note (optional)" value={note} disabled={busy} onChange={(e) => setNote(e.target.value)} />
      <button type="submit" disabled={busy || needsChars}>
        {busy ? 'Moving…' : 'Move'}
      </button>
      {kind === 'split' ? <p className="muted">Splits are even per coin type; any remainder stays in the pool.</p> : null}
      {kind === 'adjust' ? <p className="muted">A correction: use negative amounts to take coins away.</p> : null}
      {error ? (
        <p className="error" role="alert">
          Could not move coins: {error}
        </p>
      ) : null}
      {result?.stale ? (
        <p className="error" role="alert">
          An earlier attempt had already gone through, as shown below; your edits were not applied. Check the
          balances, then press Move again to make the edited move as a new one.
        </p>
      ) : null}
      {result ? <MoveResult entry={result.entry} chars={chars} /> : null}
    </form>
  )
}

function MoveResult({ entry, chars }) {
  const rows = allocationRows(entry, chars)
  if (!rows.length) {
    return (
      <p className="muted" role="status">
        Nothing moved: {formatCurrency(entry.coins)} doesn't divide into whole coins for everyone, so it stays in the pool.
      </p>
    )
  }
  return (
    <ul className="move-result" role="status">
      {rows.map((r) => (
        <li key={r.owner}>
          {r.name}: {formatCurrency(r.coins)}
        </li>
      ))}
    </ul>
  )
}
