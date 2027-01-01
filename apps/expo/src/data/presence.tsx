import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { AppState } from 'react-native'

import { request } from './http'
import { activityTime } from './polling'

const Online = createContext<readonly number[]>([])
export const useOnline = () => useContext(Online)

/** Match the web client's 20-second heartbeat. An idle window only reads the list. */
export function Presence({ account, children }: { account: number; children: ReactNode }) {
  const [online, setOnline] = useState<number[]>([])
  useEffect(() => {
    let reported = 0
    let pending = false
    const controller = new AbortController()
    const { signal } = controller
    async function refresh() {
      if (pending || AppState.currentState !== 'active') return
      pending = true
      const last = activityTime()
      try {
        const reply = await request('/api/anwesenheit', {
          method: last > reported ? 'PUT' : 'GET', account, signal, timeout: 10_000
        })
        if (!reply.ok) throw new Error()
        const ids: number[] = await reply.json()
        if (signal.aborted || !Array.isArray(ids)) return
        reported = last
        setOnline(previous => previous.length === ids.length && previous.every((id, i) => ids[i] === id) ? previous : ids)
      } catch {
        if (!signal.aborted) setOnline([])
      } finally {
        pending = false
      }
    }
    void refresh()
    const timer = setInterval(refresh, 20_000)
    const changes = AppState.addEventListener('change', next => {
      if (next === 'active') void refresh()
    })
    return () => {
      clearInterval(timer)
      controller.abort()
      changes.remove()
    }
  }, [account])

  return <Online.Provider value={online}>{children}</Online.Provider>
}
