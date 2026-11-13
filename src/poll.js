// Run fn every ms while the page is visible, and right away when it becomes
// visible again (other players' changes show up without a reload). Returns the
// cleanup for a useEffect.
export function startPolling(fn, ms, doc = document) {
  const tick = () => doc.visibilityState === 'visible' && fn()
  const id = setInterval(tick, ms)
  doc.addEventListener('visibilitychange', tick)
  return () => {
    clearInterval(id)
    doc.removeEventListener('visibilitychange', tick)
  }
}

export const POLL_MS = 15000
