import { useEffect, useRef, useState } from 'react'
import { errorMessage, expectShape } from '../api/errors.js'
import { fetchMembers } from '../api/letsroll.js'
import { party } from '../api/party.js'
import { pfsrd2 } from '../api/pfsrd2.js'
import { startPolling, POLL_MS } from '../poll.js'
import { soldParam, withSold } from '../url.js'
import { rowFacts, refSource, stackItems, itemLabel, isHidden, balanceText, characters, ownerName, groupItems, balanceRows, replaceItem, nameLookups, withNames, resolveNames, tradesFor } from '../treasure.js'
import ItemDetail from './ItemDetail.jsx'
import MoveCoins from './MoveCoins.jsx'
import AddTreasure from './AddTreasure.jsx'
import PartyRules from './PartyRules.jsx'
import Trades from './Trades.jsx'
import History from './History.jsx'
import Roster from './Roster.jsx'
import LinkGame from './LinkGame.jsx'
import DeleteParty from './DeleteParty.jsx'
import FinishLink from './FinishLink.jsx'
import { stubCharacters, gameRoster, notAdopted } from '../parties.js'

// The party's treasure: balances for the pool and every character
// (always visible), the GM's Add/Move tools (collapsed), then my items, the pool's,
// and everyone else's; trades, history and the party rules (set once) last (jy5h).
// Clicking a name opens its detail (ItemCard) in place. Masking is the API's job — a player's
// masked-unidentified items arrive with the identity already stripped.
// A party with no Let's Roll game (stub) keeps its roster in party-treasure-api, with
// a Roster panel to run it; a lets-roll campaign's comes from lets-roll (32oq). A
// stub's GM can link it to one of linkGames, their Let's Roll games (onLinked).
export default function TreasureView({ gameID, name, isGM, sub, stub = false, onLeft, linkGames = [], onLinked, onDeleted }) {
  const [data, setData] = useState(null) // null = loading
  const [chars, setChars] = useState([])
  const [former, setFormer] = useState([]) // an adopted party's old characters, for history's names
  const [rosterReady, setRosterReady] = useState(false)
  const [error, setError] = useState(null)
  const [rosterError, setRosterError] = useState(null) // roster failed: still show the treasure
  const [openID, setOpenID] = useState(null)
  const [refreshError, setRefreshError] = useState(null)
  const [names, setNames] = useState({}) // game_id → catalog name, for items released without one
  const [entries, setEntries] = useState({}) // game_id → full pfsrd2 entry (null while loading or failed), for row level/price
  const [namesFailed, setNamesFailed] = useState(0)
  const [coinRule, setCoinRule] = useState({ gameID, rule: null }) // from PartyRules' settings
  const [trades, setTrades] = useState(null) // { gameID, list }: the Trades panel's latest list, for History
  const [frozen, setFrozen] = useState(false) // an unfinished link: writes would only 409 (FinishLink)
  const [showSold, setShowSold] = useState(() => soldParam(window.location.search))
  const current = useRef(gameID) // the campaign on screen, for late refresh responses
  current.current = gameID

  useEffect(() => {
    let alive = true
    setData(null)
    setError(null)
    setRosterError(null)
    setOpenID(null)
    setRefreshError(null)
    setChars([])
    setFormer([])
    setRosterReady(false)
    setFrozen(false)
    setNames({})
    setEntries({})
    setNamesFailed(0)
    setShowSold(soldParam(window.location.search)) // a campaign switch or back/forward set a new URL
    party
      .getTreasure(gameID)
      .then((d) => alive && setData(expectShape(d, 'object', 'the treasure API')))
      .catch((e) => alive && setError(errorMessage(e)))
    loadRoster(gameID, () => alive)
    return () => {
      alive = false
    }
  }, [gameID, stub])

  // Also after a stub's roster changes. A late answer for another party is dropped.
  // A lets-roll campaign that was a stub (adopted, 32oq.3) adds its own rows: its
  // NPCs, and its old characters' names. Any other campaign answers 409: none.
  function loadRoster(g, alive = () => current.current === g) {
    const got = stub
      ? party.getCharacters(g).then((list) => ({ cs: stubCharacters(expectShape(list, 'array', 'the party roster')), old: [] }))
      : Promise.all([
          fetchMembers(g).then((members) => characters(expectShape(members, 'array', 'the party roster'))),
          party.getCharacters(g).then((own) => expectShape(own, 'array', 'the party’s own characters'), notAdopted),
        ]).then(([cs, own]) => gameRoster(cs, own))
    got
      .then(({ cs, old }) => {
        if (!alive()) return
        setChars(cs)
        setFormer(old)
        setRosterError(null)
        setRosterReady(true)
      })
      .catch((e) => alive() && setRosterError(errorMessage(e)))
  }

  // Look up each unnamed catalog item once. Failures are counted and shown; a
  // reload retries them.
  useEffect(() => {
    const ids = nameLookups(data?.items, isGM).filter((id) => !(id in names))
    if (!ids.length) return
    const g = gameID
    setNames((n) => ({ ...n, ...Object.fromEntries(ids.map((id) => [id, null])) }))
    resolveNames(ids, (id) => pfsrd2.entry(id)).then(({ names: got, failed }) => {
      if (current.current !== g) return
      setNames((n) => ({ ...n, ...got }))
      if (failed.length) {
        console.warn(`item name lookup failed for ${failed.join(', ')}`)
        setNamesFailed((c) => c + failed.length)
      }
    })
  }, [data, isGM]) // eslint-disable-line react-hooks/exhaustive-deps

  // Each catalog item's full entry, once, for its row's level and price (5ygj). A
  // failure drops the id so the next poll retries; the detail view reports its own.
  // ponytail: one request per distinct item at once; cap or batch if parties hold hundreds.
  useEffect(() => {
    const ids = [...new Set((data?.items || []).map((it) => refSource(it, isGM)).filter((r) => r.kind === 'fetch').map((r) => r.gameId))].filter((id) => !(id in entries))
    if (!ids.length) return
    const g = gameID
    setEntries((e) => ({ ...e, ...Object.fromEntries(ids.map((id) => [id, null])) }))
    for (const id of ids) {
      pfsrd2
        .entryFull(id)
        .then((e) => current.current === g && setEntries((m) => ({ ...m, [id]: e })))
        .catch(() => current.current === g && setEntries(({ [id]: _, ...rest }) => rest))
    }
  }, [data, isGM]) // eslint-disable-line react-hooks/exhaustive-deps

  // Refetch in place (no loading flash) so balances come from the server's ledger;
  // the client never re-derives them. Also polled, so other clients' changes show
  // up; a success clears any earlier failure.
  const seq = useRef(0) // latest-wins: a slow poll must not overwrite a newer refetch
  const onRefresh = () => {
    const g = gameID
    const n = ++seq.current
    party
      .getTreasure(g)
      .then((d) => {
        if (current.current !== g || n !== seq.current) return
        setData(expectShape(d, 'object', 'the treasure API'))
        setError(null)
        setRefreshError(null)
      })
      .catch((e) => current.current === g && n === seq.current && setRefreshError(errorMessage(e)))
  }
  const refresh = useRef(onRefresh)
  refresh.current = onRefresh
  useEffect(() => startPolling(() => refresh.current(), POLL_MS), [])

  if (error) return <p className="error" role="alert">Could not load treasure: {error}</p>
  if (data === null) return <p className="muted">Loading treasure…</p>

  const items = withNames(data.items, names)
  const groups = groupItems(items, chars, sub, showSold)
  const toggleSold = (on) => {
    setShowSold(on)
    window.history.replaceState(window.history.state, '', withSold(window.location.search, on))
  }
  const toggle = (id) => setOpenID((cur) => (cur === id ? null : id))
  // Show the PATCH result now; the refetch (now the latest) supersedes any older one in flight.
  const onItemChange = (updated) => {
    setData((d) => replaceItem(d, updated))
    onRefresh()
  }
  // Create then open: the first released item opens, on the refreshed list.
  const onReleased = (items) => {
    if (items[0]) setOpenID(items[0].id)
    onRefresh()
  }
  const onSold = onItemChange
  const list = (items, showOwner) => (
    <ItemList
      items={items}
      entries={entries}
      isGM={isGM}
      gameID={gameID}
      chars={chars}
      showOwner={showOwner}
      openID={openID}
      onToggle={toggle}
      onItemChange={onItemChange}
      onSold={onSold}
      onRefresh={onRefresh}
    />
  )

  return (
    <section className="treasure">
      {rosterError ? (
        <p className="error" role="alert">
          Could not load the party roster ({rosterError}), so character names and My items are unavailable.
        </p>
      ) : null}
      {namesFailed ? (
        <p className="error" role="alert">
          Could not look up the name of {namesFailed} item(s), so they show as Unknown item. Reload to try again.
        </p>
      ) : null}
      {refreshError ? (
        <p className="error" role="alert">
          Could not refresh the treasure ({refreshError}). Reload to see current balances.
        </p>
      ) : null}
      <table className="balances">
        <tbody>
          {balanceRows(data.balances, chars).map((r) => (
            <tr key={r.owner}>
              <th scope="row">{r.name}</th>
              <td>{balanceText(r.coins, coinRule.gameID === gameID ? coinRule.rule : null)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {stub && !isGM ? (
        <div className="gm-tools">
          <Roster key={`roster-${gameID}`} gameID={gameID} isGM={false} chars={chars} ready={rosterReady} failed={!!rosterError} onReload={() => loadRoster(gameID)} onLeft={onLeft} />
        </div>
      ) : null}
      {stub ? null : <FinishLink key={`finish-${gameID}`} gameID={gameID} isGM={isGM} onFinished={onRefresh} onFrozen={setFrozen} />}
      {isGM ? (
        <div className="gm-tools">
          {stub ? <Roster key={`roster-${gameID}`} gameID={gameID} isGM chars={chars} ready={rosterReady} failed={!!rosterError} onReload={() => loadRoster(gameID)} onLeft={onLeft} /> : null}
          {frozen ? null : (
            <>
            <details>
              <summary>
                <h2>Add treasure</h2>
              </summary>
              <AddTreasure key={`add-${gameID}`} gameID={gameID} onReleased={onReleased} onRefresh={onRefresh} />
            </details>
            <details>
              <summary>
                <h2>Move coins</h2>
              </summary>
              <MoveCoins key={`moves-${gameID}`} gameID={gameID} chars={chars} onRefresh={onRefresh} />
            </details>
            </>
          )}
          {stub && onLinked ? <LinkGame key={`link-${gameID}`} gameID={gameID} games={linkGames} chars={chars} rosterReady={rosterReady && !rosterError} onLinked={onLinked} /> : null}
          {!frozen && onDeleted ? <DeleteParty key={`delete-${gameID}`} gameID={gameID} name={name} chars={chars} onDeleted={onDeleted} letsRoll={!stub} /> : null}
        </div>
      ) : null}

      <label className="filter">
        <input type="checkbox" checked={showSold} onChange={(e) => toggleSold(e.target.checked)} /> Show sold items
      </label>

      {groups.mine.length ? (
        <>
          <h2>My items</h2>
          {list(groups.mine, groups.mineShowsOwner)}
        </>
      ) : null}

      <h2>Party pool</h2>
      {groups.pool.length ? list(groups.pool, false) : <p className="empty">No treasure in the pool yet.</p>}

      {groups.others.length ? (
        <>
          <h2>Held by others</h2>
          {list(groups.others, true)}
        </>
      ) : null}

      <Trades key={`trades-${gameID}`} gameID={gameID} isGM={isGM} frozen={frozen} sub={sub} chars={chars} items={items} onRefresh={onRefresh} onTrades={(list) => current.current === gameID && setTrades({ gameID, list })} />
      <History key={`history-${gameID}`} ledger={data.ledger} items={items} chars={[...chars, ...former]} trades={tradesFor(trades, gameID)} />
      <PartyRules key={`rules-${gameID}`} gameID={gameID} isGM={isGM} onSettings={(st) => current.current === gameID && setCoinRule({ gameID, rule: st.coin_rule })} />
    </section>
  )
}

// One row per stack of look-alike lots (93b2). Opening a stack shows one lot's
// detail; with several lots, its controls act on that lot's items (the note says
// how many; the word "lot" stays out of the UI, nwfu). Once it's sold or
// moved the row closes, and reopening it shows the next lot. Rows are keyed by
// the lot they show, so an open lot that changes (and leaves its stack) keeps its
// row and its detail state.
// ponytail: lot-at-a-time actions; add bulk sell/assign if big stacks get common.
const next = (lots, it) => lots[(lots.indexOf(it) + 1) % lots.length]
function ItemList({ items, entries, isGM, gameID, chars, showOwner, openID, onToggle, onItemChange, onSold, onRefresh }) {
  return (
    <ul className="item-list">
      {stackItems(items).map(({ lots, qty }) => {
        const it = lots.find((l) => l.id === openID) || lots[0]
        const label = itemLabel(it)
        const open = it.id === openID
        return (
          <li key={it.id} className={['item-row', label.isMasked && 'masked', it.status === 'sold' && 'sold'].filter(Boolean).join(' ')}>
            <div className="item-head">
              <button className="link name" aria-expanded={open} onClick={() => onToggle(it.id)}>
                {label.text}
              </button>
              {qty > 1 ? <span className="muted">×{qty}</span> : null}
              {/* Level and price, then state only when it's unusual. (5ygj) */}
              <span className="meta">
                {[
                  showOwner ? ownerName(it.owner, chars) : null,
                  ...rowFacts(it, isGM, entries, qty > 1),
                  it.status === 'sold' ? 'sold' : null,
                  it.for_sale ? 'for sale' : null,
                  isGM && isHidden(it) ? 'masked' : null,
                  isGM && it.sale_class === 'pure_treasure' ? 'pure treasure' : null,
                ]
                  .filter(Boolean)
                  // Each fact stays on one line; a wrap falls only between facts. (#48)
                  .map((f, i) => (
                    <span key={i} className="fact">
                      {i ? ' · ' : ''}
                      {f}
                    </span>
                  ))}
              </span>
            </div>
            {open ? (
              <div className="item-detail">
                {lots.length > 1 ? (
                  // Lots that arrived separately stack but never merge; step through
                  // them to act on the rest. (nwfu design)
                  <p className="muted">
                    These controls act on {it.qty || 1} of the {qty}; the rest arrived separately.{' '}
                    <button className="link" onClick={() => onToggle(next(lots, it).id)}>
                      Show the other {next(lots, it).qty || 1}
                    </button>
                  </p>
                ) : null}
                <ItemDetail item={it} isGM={isGM} gameID={gameID} chars={chars} onItemChange={onItemChange} onSold={onSold} onRefresh={onRefresh} />
              </div>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}
