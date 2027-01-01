import { useEffect } from 'react'
import { AppState } from 'react-native'

import { renewSession } from './session'
import { getWorkspace, synchronize, type WorkspaceState } from './workspace'

let lastActivity = Date.now()
export const activityTime = () => lastActivity
let wake: (() => void) | null = null

/** Touch and keyboard activity renew a session. A background poll never does. */
export function noteActivity() {
  const wasIdle = Date.now() - lastActivity > 30_000
  lastActivity = Date.now()
  if (wasIdle) wake?.()
  const workspace = getWorkspace()
  if (workspace.phase === 'ready') void renewSession(workspace.profile.id)
}

function pause(failures: number): number {
  if (failures) return Math.min(30_000, 2000 * 2 ** failures)
  const idle = Date.now() - lastActivity
  return idle < 30_000 ? 2000 : idle < 120_000 ? 10_000 : 30_000
}

/** The root stays mounted during sign-in and consent, but the timer must restart. */
export function usePolling(phase: WorkspaceState['phase']) {
  useEffect(() => startPolling(phase), [phase])
}

export function startPolling(phase: WorkspaceState['phase']) {
  if (phase === 'signedOut' || phase === 'consent') return
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  let failures = phase === 'unreachable' ? 1 : 0
  function schedule() {
    clearTimeout(timer)
    if (!stopped && AppState.currentState === 'active' && getWorkspace().phase === phase) {
      timer = setTimeout(run, pause(failures))
    }
  }
  async function run() {
    clearTimeout(timer)
    await synchronize()
    const workspace = getWorkspace()
    failures = workspace.phase === 'unreachable' || (workspace.phase === 'ready' && workspace.offline) ? failures + 1 : 0
    schedule()
  }

  wake = () => { void run() }
  lastActivity = Date.now()
  if (phase === 'loading') void run()
  else schedule()
  const subscription = AppState.addEventListener('change', next => {
    if (next !== 'active') return clearTimeout(timer)
    lastActivity = Date.now()
    void run()
  })
  // React Native Web does not forward onPointerDownCapture to the DOM.
  if (typeof document !== 'undefined') {
    document.addEventListener('pointerdown', noteActivity, true)
    document.addEventListener('keydown', noteActivity, true)
  }
  return () => {
    stopped = true
    wake = null
    clearTimeout(timer)
    subscription?.remove()
    if (typeof document !== 'undefined') {
      document.removeEventListener('pointerdown', noteActivity, true)
      document.removeEventListener('keydown', noteActivity, true)
    }
  }
}
export const refreshNow = () => wake?.()
