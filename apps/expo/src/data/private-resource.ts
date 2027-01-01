import { useFocusEffect, useNavigation } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { AppState } from 'react-native'

import { showError } from '@/components/notice'

import { connectionError, request, writeError } from './http'
import type { RequestOptions } from './http'
import { invalidateMeetings, readMeetings } from './meeting-list'
import { getWorkspace, useSelection, workspaceSession } from './workspace'

type Remote<T> = { key: string; value?: T; error?: string }

function currentAccount(account: number, session: number) {
  const state = getWorkspace()
  return session === workspaceSession() && state.phase === 'ready' && state.profile.id === account
}

function problem(response: Response) {
  if (response.status === 404) return 'Dieser Eintrag ist für dich nicht verfügbar.'
  if (response.status === 422) return 'Diese Adresse ist für den Versand nicht freigegeben.'
  return writeError(response)
}

/** Applications, invitations and events never enter /api/stand or its optimistic cache. */
export function usePrivateResource<T>(path: string | null, interval = 0) {
  const account = useSelection(state => state.profile.id) ?? 0
  const session = workspaceSession()
  const key = session + '/' + account + '/' + path
  const [state, set] = useState<Remote<T>>({ key })
  const pending = useRef<AbortController | null>(null)
  const load = useCallback(async (fresh: boolean) => {
    if (!path || !currentAccount(account, session)) return
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    const relevant = () => !controller.signal.aborted && currentAccount(account, session)
    try {
      if (path === '/api/termine') {
        const result = await readMeetings(account, signal => request(path, { account, signal }), fresh)
        if (result && relevant()) set('error' in result ? { key, error: problem(result.error) } : { key, value: result.value as T })
        return
      }
      // The service only returns the signed-in member's invitation link on POST.
      const options = path === '/api/einladungslink' ? { method: 'POST' as const, form: {} } : {}
      const response = await request(path, { ...options, account, signal: controller.signal })
      if (!response.ok) {
        if (relevant()) {
          if (path.startsWith('/api/termine/')) invalidateMeetings()
          set({ key, error: problem(response) })
        }
        return
      }
      const value = await response.json() as T
      if (relevant()) set({ key, value })
    } catch {
      if (relevant()) set(old => ({ key, value: old.key === key ? old.value : undefined, error: connectionError }))
    } finally {
      if (pending.current === controller) pending.current = null
    }
  }, [path, account, session, key])

  const reload = useCallback(() => load(true), [load])
  useFocusEffect(useCallback(() => {
    if (!path) return
    void load(false)
    const timer = interval ? setInterval(() => {
      if (!pending.current && AppState.currentState === 'active') void reload()
    }, interval) : null
    const listener = AppState.addEventListener('change', status => {
      if (status === 'active') void reload()
    })
    return () => {
      pending.current?.abort()
      if (timer) clearInterval(timer)
      listener.remove()
    }
  }, [path, load, reload, interval]))

  function replace(value?: T) {
    pending.current?.abort()
    set({ key, value })
  }
  return { ...(path && state.key === key ? state : {}), reload, replace }
}

export function usePrivateWrite() {
  const account = useSelection(state => state.profile.id) ?? 0
  const session = workspaceSession()
  const navigation = useNavigation()
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  async function submit<T>(path: string, options: RequestOptions, messages: Record<number, string> = {}): Promise<T | undefined> {
    if (lock.current || !currentAccount(account, session)) return
    lock.current = true
    setBusy(true)
    const relevant = () => currentAccount(account, session) && navigation.isFocused()
    try {
      const response = await request(path, { ...options, account })
      if (!response.ok) {
        if (relevant()) showError(messages[response.status] ?? problem(response))
        return
      }
      const result = response.status === 204 ? true : await response.json()
      if (relevant()) return result as T
    } catch {
      if (relevant()) showError(connectionError)
    } finally {
      if (path.startsWith('/api/termine') && currentAccount(account, session)) invalidateMeetings()
      lock.current = false
      setBusy(false)
    }
  }
  return { busy, submit }
}
