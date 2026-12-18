import { useEffect, useRef, useState } from 'react'
import { errorMessage, expectShape } from '../api/errors.js'
import { party } from '../api/party.js'
import {
  POOL,
  MOVE_DENOMS,
  myOwners,
  tradeActions,
  tradeBody,
  isStaleTrade,
  tradeItemNames,
  ownerName,
  formatCurrency,
  itemLabel,
  stackItems,
  pickLines,
  withError,
  onlyOpen,
} from '../treasure.js'
import { ulid } from '../ulid.js'
import { startPolling, POLL_MS } from '../poll.js'

const blank = () => ({ pp: '', gp: '', sp: '', cp: '' })
const RECENT = 5 // resolved trades shown under the open ones

// Trades between owners, open to every member. Who may act for which side is the
// UI's call (myOwners); the API trusts the claimed sides for now. Offers are
// checked again by the API at accept time, so a stale offer fails there with 409.
export default function Trades({ gameID, isGM, frozen, sub, chars, items, onRefresh, onTrades }) {
  const [trades, setTrades] = useState(null)
  const [error, setError] = useState(null)
  const [actionErrors, setActionErrors] = useState({}) // by trade id; outlives its row, which a reload may remove
  const setActionError = (id, msg) => setActionErrors((e) => withError(e, id, msg))
  const seq = useRef(0) // only the latest reload may land; an older one would resurrect a resolved trade
  const mine = myOwners(chars, sub, isGM)

  const load = () => {
    const n = ++seq.current
    party
      .listTrades(gameID)
      .then((t) => {
        if (n !== seq.current) return
        const list = expectShape(t, 'array', 'the trade list')
        setTrades(list)
        onTrades?.(list)
        setError(null)
      })
      .catch((e) => n === seq.current && setError(errorMessage(e)))
  }

  useEffect(() => {
    load()
    return startPolling(load, POLL_MS)
  }, []) // once per mount: the parent keys this panel by gameID

  // Any trade change can move items and coins: refetch both lists.
  const changed = () => {
    load()
    onRefresh()
  }

  const open = (trades || []).filter((t) => t.status === 'offered')
  const recent = (trades || []).filter((t) => t.status !== 'offered').slice(-RECENT).reverse()
  return (
    <section className="trades">
      <h2>Trades</h2>
      {error ? <p className="error" role="alert">Could not load trades: {error}</p> : null}
      {trades === null && !error ? <p className="muted">Loading trades…</p> : null}
      {Object.entries(actionErrors).map(([id, msg]) => (
        <p key={id} className="error" role="alert">
          {msg}
        </p>
      ))}
      {trades && !open.length ? <p className="empty">No open trades.</p> : null}
      <ul className="trade-list">
        {open.map((t) => (
          <TradeRow
            key={t.id}
            trade={t}
            gameID={gameID}
            chars={chars}
            items={items}
            actions={tradeActions(t, mine)}
            onChanged={changed}
            onError={setActionError}
          />
        ))}
      </ul>
      {mine.length ? (
        <OfferForm
          gameID={gameID}
          chars={chars}
          items={items}
          mine={mine}
          isGM={isGM}
          frozen={frozen}
          onChanged={changed}
          onOffered={() => setActionErrors((e) => onlyOpen(e, open.map((t) => t.id)))}
        />
      ) : null}
      {recent.length ? (
        <>
          <h3>Recent</h3>
          <ul className="trade-list muted">
            {recent.map((t) => (
              <li key={t.id}>
                <TradeText trade={t} chars={chars} items={items} /> · {t.status}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  )
}

function TradeText({ trade, chars, items }) {
  const what = [...tradeItemNames(trade, items), ...(formatCurrency(trade.coins) === '—' ? [] : [formatCurrency(trade.coins)])]
  return (
    <>
      {ownerName(trade.from, chars)} → {ownerName(trade.to, chars)}: {what.join(', ')}
      {trade.note ? ` (${trade.note})` : ''}
    </>
  )
}

const LABELS = { accept: 'Accept', decline: 'Decline', cancel: 'Cancel offer' }

function TradeRow({ trade, gameID, chars, items, actions, onChanged, onError }) {
  const [busy, setBusy] = useState(false)
  const act = (action) => {
    setBusy(true)
    onError(trade.id, null)
    party
      .resolveTrade(gameID, trade.id, action)
      .then(() => onChanged())
      .catch((e) => {
        const which = `${ownerName(trade.from, chars)} → ${ownerName(trade.to, chars)}`
        onError(trade.id, `Could not ${LABELS[action].toLowerCase()} the trade ${which}: ${errorMessage(e)}`)
        onChanged() // a 409 means it already moved on: show where it is now
      })
      .finally(() => setBusy(false))
  }
  return (
    <li className="trade-row">
      <TradeText trade={trade} chars={chars} items={items} />{' '}
      {actions.map((a) => (
        <button key={a} disabled={busy} onClick={() => act(a)}>
          {LABELS[a]}
        </button>
      ))}
    </li>
  )
}

// A new offer. One client_ulid per attempt, reused on retry (a lost response
// replays instead of offering twice), fresh after a success; an answer that
// isn't the offer just sent means an earlier attempt landed and edits weren't applied.
export function OfferForm({ gameID, chars, items, mine, isGM, frozen, onChanged, onOffered }) {
  const [from, setFrom] = useState(mine[0])
  const [to, setTo] = useState('')
  const [counts, setCounts] = useState({}) // stack key → how many of its items to offer (nwfu)
  const [coins, setCoins] = useState(blank)
  const [note, setNote] = useState('')
  const [clientUlid, setClientUlid] = useState(ulid)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [stale, setStale] = useState(false)

  const owners = [POOL, ...chars.map((c) => c.owner)]
  const held = (items || []).filter((it) => it.status !== 'sold' && (it.owner || POOL) === from)
  const pickFrom = (o) => {
    setFrom(o)
    setCounts({}) // items belong to the old side
    if (to === o) setTo('')
  }
  const stacks = stackItems(held)
  // A cleared field stays empty (none offered) instead of snapping to 0.
  const setCount = (st, n) =>
    setCounts(({ [st.key]: _, ...c }) => (n === '' ? c : { ...c, [st.key]: Math.max(0, Math.min(st.qty, Math.trunc(Number(n)) || 0)) }))

  const submit = (e) => {
    e.preventDefault()
    // Lines from the stacks the From side holds now: a reload that dropped or shrank
    // a stack can't make an unseen item ride along, and a count over what's left
    // is capped. Whole items first, then part of one. (nwfu)
    const lines = stacks.flatMap((st) => pickLines(st.lots, Math.min(st.qty, counts[st.key] || 0)))
    const { body, error: bad } = tradeBody({ from, to, lines, coins, note }, clientUlid)
    if (bad) {
      setError(bad)
      return
    }
    setBusy(true)
    setError(null)
    setStale(false)
    party
      .offerTrade(gameID, body)
      .then((res) => {
        const replayed = isStaleTrade(body, expectShape(res, 'object', 'the trade offer'))
        setStale(replayed)
        if (!replayed) {
          setCounts({})
          setCoins(blank())
          setNote('')
        }
        setClientUlid(ulid())
        onOffered()
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => {
        setBusy(false)
        onChanged()
      })
  }

  return (
    <form className="offer-form" onSubmit={submit}>
      <h3>Offer a trade</h3>
      {frozen ? (
        <p id="offer-frozen" className="warn">
          Moving this party into Let’s Roll didn’t finish, so trades can’t be offered yet.{' '}
          {isGM ? 'Use Finish linking above.' : 'Your GM can finish it.'}
        </p>
      ) : null}
      <label>
        From{' '}
        <select value={from} disabled={busy || mine.length === 1} onChange={(e) => pickFrom(e.target.value)}>
          {mine.map((o) => (
            <option key={o} value={o}>
              {ownerName(o, chars)}
            </option>
          ))}
        </select>
      </label>
      <label>
        To{' '}
        <select value={to} disabled={busy} onChange={(e) => setTo(e.target.value)}>
          <option value="">Pick…</option>
          {owners
            .filter((o) => o !== from)
            .map((o) => (
              <option key={o} value={o}>
                {ownerName(o, chars)}
              </option>
            ))}
        </select>
      </label>
      {held.length ? (
        <fieldset className="among" disabled={busy}>
          <legend>Items</legend>
          <ul className="offer-items">
            {stacks.map((st) => {
              const name = itemLabel(st.lots[0]).text
              const n = Math.min(st.qty, counts[st.key] || 0)
              return (
                <li key={st.key}>
                  {st.qty === 1 ? (
                    <label>
                      <input type="checkbox" checked={n === 1} onChange={(e) => setCount(st, e.target.checked ? 1 : 0)} /> {name}
                    </label>
                  ) : (
                    <label>
                      {name}: offer{' '}
                      <input
                        type="number"
                        min="0"
                        max={st.qty}
                        className="coin"
                        value={counts[st.key] ?? ''}
                        placeholder="0"
                        onChange={(e) => setCount(st, e.target.value)}
                      />{' '}
                      of {st.qty}
                    </label>
                  )}
                </li>
              )
            })}
          </ul>
        </fieldset>
      ) : null}
      <div className="coins">
        {MOVE_DENOMS.map((d) => (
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
      </div>
      <input type="text" placeholder="Note (optional)" value={note} disabled={busy} onChange={(e) => setNote(e.target.value)} />
      <button type="submit" disabled={busy || frozen} aria-describedby={frozen ? 'offer-frozen' : undefined}>
        {busy ? 'Offering…' : 'Offer'}
      </button>
      {stale ? (
        <p className="error" role="alert">
          An earlier offer had already gone through (see the list); your edits were not applied. Press Offer again to make
          the edited offer as a new one.
        </p>
      ) : null}
      {error ? (
        <p className="error" role="alert">
          Could not offer: {error}
        </p>
      ) : null}
    </form>
  )
}
