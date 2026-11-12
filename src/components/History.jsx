import { useState } from 'react'
import { ledgerRows, formatCurrency } from '../treasure.js'

const SHOWN = 10

// Read-only coin and treasure history from the party ledger, newest first.
export default function History({ ledger, items, chars }) {
  const [all, setAll] = useState(false)
  const rows = ledgerRows(ledger, items, chars)
  const shown = all ? rows : rows.slice(0, SHOWN)

  return (
    <section className="history">
      <h2>History</h2>
      {rows.length ? (
        <ul className="history-list">
          {shown.map((r) => (
            <li key={r.id}>
              <span className="muted">{new Date(r.at).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })}</span>{' '}
              <strong>{r.label}</strong>
              {r.items.length ? `: ${r.items.join(', ')}` : ''}
              {r.moves.length ? ` · ${r.moves.map((m) => `${m.name} ${formatCurrency(m.coins)}`).join(', ')}` : ''}
              {r.note ? <span className="muted"> · {r.note}</span> : null}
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
