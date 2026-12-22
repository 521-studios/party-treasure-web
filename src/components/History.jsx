import { useState } from 'react'
import { ledgerRows, formatCurrency } from '../treasure.js'

const SHOWN = 10

// Today's events by time, older ones by date (the full time is the hover title).
const when = (at) => {
  const d = new Date(at)
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString(undefined, { timeStyle: 'short' })
    : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}

// Read-only history, newest first: the coin ledger, accepted trades (items, both
// sides and the typed note) and item events (identifies, GM moves).
export default function History({ ledger, items, chars, trades }) {
  const [all, setAll] = useState(false)
  const rows = ledgerRows(ledger, items, chars, trades)
  const shown = all ? rows : rows.slice(0, SHOWN)

  return (
    <section className="history">
      <h2>History</h2>
      {rows.length ? (
        <ul className="history-list">
          {shown.map((r) => (
            <li key={r.id}>
              <time className="muted" dateTime={r.at} title={new Date(r.at).toLocaleString()}>
                {when(r.at)}
              </time>{' '}
              <span>
                <strong>{r.label}</strong>
                {r.who ? ` ${r.who}` : ''}
                {r.items.length ? `: ${r.items.join(', ')}` : ''}
                {r.moves.length ? ` · ${r.moves.map((m) => `${m.name} ${formatCurrency(m.coins)}`).join(', ')}` : ''}
                {r.note ? <span className="muted"> · {r.note}</span> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">Nothing has happened yet.</p>
      )}
      {rows.length > SHOWN ? (
        <button type="button" className="link" onClick={() => setAll((a) => !a)}>
          {all ? 'Show recent' : `Show all (${rows.length})`}
        </button>
      ) : null}
    </section>
  )
}
