import { useEffect, useState } from 'react'
import { access } from '../access.js'
import { errorMessage, expectShape } from '../api/errors.js'
import { party } from '../api/party.js'
import { characterStatus, inviteURL } from '../parties.js'
import { ulid } from '../ulid.js'

// A party with no Let's Roll game keeps its own roster (32oq). The GM adds
// characters (an NPC is theirs alone; the rest wait for a player), marks NPCs,
// takes characters back, and runs the invite link. A player can leave their
// character. Every change reloads the roster (onReload); leaving your last
// character leaves the party (onLeft). Starts open while the party has no characters.
export default function Roster({ gameID, isGM, chars, ready, failed, onReload, onLeft }) {
  const [open, setOpen] = useState(null) // null until toggled: follow "no characters yet"
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const act = (fn, after = onReload) => {
    setBusy(true)
    setError(null)
    fn()
      .then(after)
      .catch((e) => {
        setError(errorMessage(e))
        onReload() // a failed change may still have landed, or the roster moved under us
      })
      .finally(() => setBusy(false))
  }
  const leave = (c) => {
    if (!window.confirm(`Leave ${c.name}? The GM can invite you back.`)) return
    const last = chars.filter((x) => x.mine).length === 1
    act(() => party.unclaim(gameID, c.id), last ? onLeft : onReload)
  }
  const takeBack = (c) => {
    if (!window.confirm(`Take ${c.name} back from their player? It keeps its items.`)) return
    act(() => party.unclaim(gameID, c.id))
  }

  return (
    <details open={open ?? (isGM && ready && chars.length === 0)} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <h2>{isGM ? 'Characters & invite' : 'Characters'}</h2>
      </summary>
      <div className="roster">
        {chars.length ? (
          <ul className="roster-list">
            {chars.map((c) => (
              <li key={c.owner}>
                <span className="name">{c.name}</span> <span className="muted">({characterStatus(c)})</span>
                {isGM ? (
                  <>
                    <button type="button" className="link" disabled={busy} onClick={() => act(() => party.updateCharacter(gameID, c.id, { npc: !c.npc }))}>
                      {c.npc ? 'Not an NPC' : 'Make NPC'}
                    </button>
                    {c.claimed && !c.mine ? (
                      <button type="button" className="link" disabled={busy} onClick={() => takeBack(c)}>
                        Take back
                      </button>
                    ) : null}
                  </>
                ) : c.mine ? (
                  <button type="button" className="link" disabled={busy} onClick={() => leave(c)}>
                    Leave
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">{ready ? 'No characters yet.' : failed ? null : 'Loading characters…'}</p>
        )}
        {failed ? <p className="error">Could not load the characters, so this list may be out of date. Reload to try again.</p> : null}
        {error ? <p className="error" role="alert">{error}</p> : null}
        {isGM ? (
          <>
            <AddCharacter gameID={gameID} onAdded={onReload} />
            <InviteLink gameID={gameID} />
          </>
        ) : null}
      </div>
    </details>
  )
}

// GM: a placeholder for a player to claim, or (NPC) one only the GM plays. The
// client_ulid is the character's id, kept after a failure so a retry can't add it twice.
function AddCharacter({ gameID, onAdded }) {
  const [name, setName] = useState('')
  const [npc, setNpc] = useState(false)
  const [clientUlid, setClientUlid] = useState(ulid)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const submit = (e) => {
    e.preventDefault()
    const n = name.trim()
    if (!n) return setError('Give the character a name.')
    setBusy(true)
    setError(null)
    party
      .addCharacter(gameID, { name: n, client_ulid: clientUlid, npc })
      .then((c) => {
        expectShape(c, 'object', 'the new character')
        setName('')
        setNpc(false)
        setClientUlid(ulid())
        onAdded()
      })
      .catch((err) => setError(errorMessage(err)))
      .finally(() => setBusy(false))
  }

  return (
    <form className="add-character" onSubmit={submit}>
      <h3>Add a character</h3>
      <label>
        Name <input value={name} onChange={(e) => setName(e.target.value)} maxLength={100} disabled={busy} />
      </label>
      <label>
        <input type="checkbox" checked={npc} onChange={(e) => setNpc(e.target.checked)} disabled={busy} /> NPC (only you play it; the
        invite link never offers it)
      </label>
      <button type="submit" disabled={busy}>
        Add character
      </button>
      {error ? <p className="error" role="alert">{error}</p> : null}
    </form>
  )
}

// Whoever has the link can join, so data-report-hide keeps it out of a report's picture.
export function InviteField({ link }) {
  return <input readOnly value={link} aria-label="invite link" data-report-hide onFocus={(e) => e.target.select()} />
}

// GM: the party's one invite link. The API keeps only its hash, so the link shows
// once, right after it's made; making a new one revokes the old.
function InviteLink({ gameID }) {
  const [state, setState] = useState(null) // null loading | { none } | { created_at, expires_at? }
  const [link, setLink] = useState(null)
  const [openToAll, setOpenToAll] = useState(null)
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    party
      .getInvite(gameID)
      .then((s) => alive && setState(expectShape(s, 'object', 'the invite')))
      .catch((e) => alive && (e?.status === 404 ? setState({ none: true }) : setError(errorMessage(e))))
    return () => {
      alive = false
    }
  }, [gameID])

  useEffect(() => {
    access.openToAll().then(setOpenToAll)
  }, [])

  const make = () => {
    if (!state?.none && !window.confirm('Make a new invite link? The old one stops working.')) return
    setBusy(true)
    setError(null)
    setCopied(false)
    party
      .makeInvite(gameID)
      .then((r) => {
        const got = expectShape(r, 'object', 'the invite')
        if (!got.token) throw new Error('the invite came back without its link')
        setLink(inviteURL(window.location.origin, got.token))
        setState({ created_at: got.created_at, expires_at: got.expires_at })
      })
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setBusy(false))
  }
  const revoke = () => {
    if (!window.confirm('Revoke the invite link? Players who already joined stay.')) return
    setBusy(true)
    setError(null)
    party
      .revokeInvite(gameID)
      .then(() => {
        setLink(null)
        setState({ none: true })
      })
      .catch((e) => setError(errorMessage(e)))
      .finally(() => setBusy(false))
  }
  const copy = () => {
    setError(null)
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(link)) // no clipboard API off https: falls to the message
      .then(
        () => setCopied(true),
        () => setError('Could not copy: select the link and copy it.'),
      )
  }

  return (
    <div className="invite">
      <h3>Invite link</h3>
      {openToAll === false ? <p className="muted">Party Treasure isn’t open to everyone yet. Whoever accepts this can usually get into it too.</p> : null}
      {state === null && !error ? <p className="muted">Loading…</p> : null}
      {state?.none ? <p className="muted">No invite link. Make one and send it to your players.</p> : null}
      {state && !state.none && !link ? (
        <p className="muted">
          A link made {new Date(state.created_at).toLocaleDateString()} is active
          {state.expires_at ? ` until ${new Date(state.expires_at).toLocaleDateString()}` : ''}. It can’t be shown again; make a new
          one if you need it.
        </p>
      ) : null}
      {link ? (
        <>
          <p>Send this to your players. Copy it now: it can’t be shown again.</p>
          <div className="invite-link">
            <InviteField link={link} />
            <button type="button" onClick={copy}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </>
      ) : null}
      {state ? (
        <p>
          <button type="button" disabled={busy} onClick={make}>
            {state.none ? 'Make invite link' : 'Make a new link'}
          </button>{' '}
          {!state.none ? (
            <button type="button" className="link" disabled={busy} onClick={revoke}>
              Revoke link
            </button>
          ) : null}
        </p>
      ) : null}
      {error ? <p className="error" role="alert">{error}</p> : null}
    </div>
  )
}
