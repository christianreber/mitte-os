import { useIsFocused, usePathname } from 'expo-router'
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'

import { isSessionId, isUpdating, type Development } from '@/domain/development'

import { useSelection, workspaceSession } from './workspace'

type Entry = { id: string; title: string; shared: boolean; updating: boolean }
type History = { scope: string; entries: Entry[] }
let history: History | undefined
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function publish(next?: History) {
  history = next
  for (const listener of listeners) listener()
}

export const isDevelopmentPath = (path: string) => path === '/entwicklung' || path.startsWith('/entwicklung/')

function useScope() {
  const path = usePathname()
  return useSelection(({ profile }) => profile.development === true && isDevelopmentPath(path)
    ? workspaceSession() + '/' + profile.id + path
    : undefined)
}

// The focused workspace already fetches the authorized list. Expose only its
// titles and navigation metadata for the lifetime of this account and route.
export function useDevelopmentHistory(project: Development | undefined) {
  const scope = useScope()
  const [mounted] = useState(scope)
  const focused = useIsFocused()
  const viewer = useRef<string | undefined>(undefined)
  useLayoutEffect(() => {
    if (!scope || scope !== mounted || !focused || !project?.viewer.id) return
    viewer.current ??= project.viewer.id
    if (viewer.current !== project.viewer.id) return
    const entries = project.sessions.filter(session => isSessionId(session.id)).map(session => ({
      id: session.id,
      title: session.owned ? session.title : 'Geteilte Änderung · ' + (session.candidateCommit ?? session.id).slice(0, 7),
      shared: !session.owned,
      updating: isUpdating(session)
    }))
    const snapshot = { scope, entries }
    publish(snapshot)
    return () => { if (history === snapshot) publish() }
  }, [scope, mounted, focused, project])
}

export function useRecentSessions() {
  const scope = useScope()
  const read = () => history?.scope === scope ? history?.entries : undefined
  return useSyncExternalStore(subscribe, read, () => undefined)
}
