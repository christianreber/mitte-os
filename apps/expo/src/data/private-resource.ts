import { useFocusEffect, useNavigation } from 'expo-router'
import { useCallback, useRef, useState } from 'react'
import { AppState } from 'react-native'

import { showError } from '@/components/notice'

import { connectionError, request, writeError } from './http'
import type { RequestOptions } from './http'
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

type Read<T> = (path: string, account: number, signal: AbortSignal, fresh: boolean) =>
  Promise<ReadResult<T> | undefined>

type ReadResult<T> = { value: T; error?: never } | { error: Response; value?: never }

export async function readPrivate<T>(path: string, account: number, signal: AbortSignal, options: RequestOptions = {}): Promise<ReadResult<T>> {
  const response = await request(path, { ...options, account, signal })
  return response.ok ? { value: await response.json() as T } : { error: response }
}

/** Only the last request in the same session and screen may publish a result. */
export function usePrivateResource<T>(path: string | null, interval = 0, options: { read?: Read<T>; onDenied?: () => void } = {}) {
  const { read, onDenied } = options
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
      const result = read
        ? await read(path, account, controller.signal, fresh)
        : await readPrivate<T>(path, account, controller.signal)
      if (!result || !relevant()) return
      if (result.error) {
        onDenied?.()
        set({ key, error: problem(result.error) })
      } else set({ key, value: result.value })
    } catch {
      if (relevant()) set(old => ({ key, value: old.key === key ? old.value : undefined, error: connectionError }))
    } finally {
      if (pending.current === controller) pending.current = null
    }
  }, [path, account, session, key, read, onDenied])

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

export function usePrivateWrite(onSettled?: () => void) {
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
      if (currentAccount(account, session)) onSettled?.()
      lock.current = false
      setBusy(false)
    }
  }
  return { busy, submit }
}
