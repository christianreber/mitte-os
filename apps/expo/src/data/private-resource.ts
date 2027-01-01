import { useFocusEffect, useNavigation } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { AppState } from 'react-native'

import { showError } from '@/components/notice'

import { connectionError, request, writeError } from './http'
import type { RequestOptions } from './http'
import { getWorkspace, useWorkspace } from './workspace'

type Remote<T> = { key: string; value?: T; error?: string }

function currentAccount(account: number) {
  const state = getWorkspace()
  return state.phase === 'ready' && state.profile.id === account
}

function problem(response: Response) {
  if (response.status === 404) return 'Dieser Eintrag ist für dich nicht verfügbar.'
  if (response.status === 422) return 'Diese Adresse ist für den Versand nicht freigegeben.'
  return writeError(response)
}

/** Applications, invitations and events never enter /api/stand or its optimistic cache. */
export function usePrivateResource<T>(path: string | null, interval = 0) {
  const { profile: { id: account } } = useWorkspace()
  const key = account + '/' + path
  const [state, set] = useState<Remote<T>>({ key })
  const pending = useRef<AbortController | null>(null)
  const reload = useCallback(async () => {
    if (!path || !currentAccount(account)) return
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    const relevant = () => !controller.signal.aborted && currentAccount(account)
    try {
      // The service only returns the signed-in member's invitation link on POST.
      const options = path === '/api/einladungslink' ? { method: 'POST' as const, form: {} } : {}
      const response = await request(path, { ...options, account, signal: controller.signal })
      if (!response.ok) {
        if (relevant()) set({ key, error: problem(response) })
        return
      }
      const value = await response.json() as T
      if (relevant()) set({ key, value })
    } catch {
      if (relevant()) set(old => ({ key, value: old.key === key ? old.value : undefined, error: connectionError }))
    } finally {
      if (pending.current === controller) pending.current = null
    }
  }, [path, account, key])

  useFocusEffect(useCallback(() => {
    if (!path) return
    void reload()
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
  }, [path, reload, interval]))

  function replace(value?: T) {
    pending.current?.abort()
    set({ key, value })
  }
  return { ...(path && state.key === key ? state : {}), reload, replace }
}

export function usePrivateWrite() {
  const { profile: { id: account } } = useWorkspace()
  const navigation = useNavigation()
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)
  async function submit<T>(path: string, options: RequestOptions, messages: Record<number, string> = {}): Promise<T | undefined> {
    if (lock.current || !currentAccount(account)) return
    lock.current = true
    setBusy(true)
    const relevant = () => currentAccount(account) && navigation.isFocused()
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
      lock.current = false
      setBusy(false)
    }
  }
  return { busy, submit }
}
