import { useEffect, useRef, useState } from 'react'

// A dropdown for the brand band and title bar (okpe): the app switcher, the account
// menu and the campaign switcher. A button that opens a list of links or buttons;
// it closes on Escape (focus back on the button), a click outside, or a pick.
// Phones get full-width rows (styles.css .menu-list).
// heading (e.g. 'h1') wraps the button, so the app or campaign name stays a heading.
export default function Menu({ label, trigger, heading: Heading, className = '', align = 'left', children }) {
  const [open, setOpen] = useState(false)
  const root = useRef(null)
  const button = useRef(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e) => root.current && !root.current.contains(e.target) && setOpen(false)
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  const btn = (
    <button ref={button} type="button" className="menu-trigger" aria-label={label} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
      <span className="label">{trigger}</span>
      <span className="caret" aria-hidden="true">▼</span>
    </button>
  )
  return (
    <div className={`menu ${className}`} ref={root}>
      {Heading ? <Heading className="menu-heading">{btn}</Heading> : btn}
      {open ? (
        // A pick (any link or button inside) closes the menu.
        <div className={`menu-list ${align}`} onClick={(e) => e.target.closest('a, button') && setOpen(false)}>
          {children}
        </div>
      ) : null}
    </div>
  )
}
