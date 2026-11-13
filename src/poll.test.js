import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { startPolling } from './poll.js'

const fakeDoc = () => {
  const listeners = new Set()
  return {
    visibilityState: 'visible',
    addEventListener: (_, f) => listeners.add(f),
    removeEventListener: (_, f) => listeners.delete(f),
    fire: () => listeners.forEach((f) => f()),
    listeners,
  }
}

test('polls only while visible, refreshes on return, stops on cleanup', () => {
  mock.timers.enable({ apis: ['setInterval'] })
  try {
    const doc = fakeDoc()
    let n = 0
    const stop = startPolling(() => n++, 1000, doc)
    mock.timers.tick(1000)
    assert.equal(n, 1)
    doc.visibilityState = 'hidden'
    doc.fire()
    mock.timers.tick(3000)
    assert.equal(n, 1, 'hidden: no polls')
    doc.visibilityState = 'visible'
    doc.fire()
    assert.equal(n, 2, 'becoming visible refreshes at once')
    stop()
    mock.timers.tick(5000)
    doc.fire()
    assert.equal(n, 2, 'stopped')
    assert.equal(doc.listeners.size, 0)
  } finally {
    mock.timers.reset()
  }
})
