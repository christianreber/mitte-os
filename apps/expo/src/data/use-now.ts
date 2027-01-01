import { useEffect, useState, useSyncExternalStore } from 'react'

import { relativeTime } from '@/domain/time'

const listeners = new Set<() => void>()
let timer: ReturnType<typeof setInterval> | undefined

function onMinute(listener: () => void) {
  listeners.add(listener)
  if (listeners.size === 1) timer = setInterval(() => listeners.forEach(tick => tick()), 60_000)
  return () => {
    listeners.delete(listener)
    if (!listeners.size) clearInterval(timer)
  }
}

/** Share one timer. Only rows whose formatted label changes need another render. */
export function useRelativeTime(time: number) {
  const read = () => relativeTime(time)
  return useSyncExternalStore(onMinute, read, read)
}

export function useNow() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => onMinute(() => setNow(Date.now())), [])
  return now
}
