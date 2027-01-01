import { useCallback, useSyncExternalStore, type SetStateAction } from 'react'

import type { ProjectDraft } from '@/domain/project-editor'

import type { PickedImage } from './attachments'

export type Draft = { text: string; images: PickedImage[]; replyTo?: string; project?: ProjectDraft }
const empty: Draft = { text: '', images: [] }

/** Drafts stay in memory, so changing screens or a failed request loses nothing. */
const drafts = new Map<string, Draft>()
const listeners = new Set<() => void>()
const notify = () => { for (const listener of listeners) listener() }

export function setDraft(key: string, change: Partial<Draft>) {
  const next = { ...(drafts.get(key) ?? empty), ...change }
  if (!next.text && !next.images.length && next.replyTo === undefined && !next.project) drafts.delete(key)
  else drafts.set(key, next)
  notify()
}
export const getDraft = (key: string): Draft => drafts.get(key) ?? empty
export function clearDrafts() {
  drafts.clear()
  forms.clear()
  notify()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export const useDraft = (key: string) => useSyncExternalStore(subscribe, () => getDraft(key), () => getDraft(key))

/** Keep edited values only. Untouched forms follow updates from other clients. */
const forms = new Map<string, unknown>()
export function useFormDraft<T>(key: string, initial: T) {
  const read = () => forms.get(key) as T | undefined
  const saved = useSyncExternalStore(subscribe, read, read)
  const set = useCallback((change: SetStateAction<T>) => {
    const current = (forms.get(key) as T | undefined) ?? initial
    forms.set(key, typeof change === 'function' ? (change as (previous: T) => T)(current) : change)
    notify()
  }, [key, initial])
  const clear = useCallback(() => { forms.delete(key); notify() }, [key])
  return [saved ?? initial, set, clear] as const
}
