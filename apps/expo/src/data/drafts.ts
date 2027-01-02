import { useCallback, useEffect, useSyncExternalStore, type SetStateAction } from 'react'

import type { PollDraft } from '@/domain/polls'
import type { ProjectDraft } from '@/domain/project-editor'
import type { Message } from '@/domain/types'

import type { PickedImage } from './attachments'
import { createDraftRecovery } from './draft-recovery.ts'
import type { draftStorage } from './draft-storage.ts'
import type { SaveResult } from './workspace'

export type Draft = { offset?: number; text: string; images: PickedImage[]; replyTo?: string; poll?: PollDraft; project?: ProjectDraft }
const empty: Draft = { text: '', images: [] }

let storage: typeof draftStorage | undefined
// Install before the session gate. A member can sign out from the consent
// screen without ever opening the workspace or restoring a checkpoint.
export function installDraftStorage(store: typeof draftStorage) {
  storage = store
}

let owner: number | undefined
let timer: ReturnType<typeof setTimeout> | undefined
let stopWatching: (() => void) | undefined
const recovery = createDraftRecovery()
const drafts = new Map<string, Draft>()
const sending = new Map<string, Draft>()
/** Chat messages leave the composer before the service confirms them. */
let unsent: Message[] = []
const listeners = new Map<string, Set<() => void>>()
function flush() {
  if (timer === undefined || owner === undefined) return
  clearTimeout(timer)
  timer = undefined
  storage?.write(recovery.checkpoint(owner, drafts, forms, undefined, unsent))
}

/** Saved at once, so a reload right after sending cannot lose the message. */
export function keepUnsent(messages: Message[]) {
  if (messages.length === unsent.length && messages.every((message, i) => message === unsent[i])) return
  unsent = messages
  if (owner === undefined) return
  clearTimeout(timer)
  timer = undefined
  storage?.write(recovery.checkpoint(owner, drafts, forms, undefined, unsent))
}

function notify(key: string) {
  // A bounded interval also saves during continuous typing.
  if (storage && owner !== undefined && timer === undefined) timer = setTimeout(flush, 250)
  listeners.get(key)?.forEach(listener => listener())
}

export function subscribeDraft(key: string, listener: () => void) {
  const group = listeners.get(key) ?? new Set<() => void>()
  group.add(listener)
  listeners.set(key, group)
  return () => {
    group.delete(listener)
    if (!group.size) listeners.delete(key)
  }
}

function useValue<T>(key: string, read: () => T) {
  const subscribe = useCallback((listener: () => void) => subscribeDraft(key, listener), [key])
  return useSyncExternalStore(subscribe, read, read)
}

// Keep the in-flight comment for retry, but start the next edit in a clean composer.
function editableDraft(key: string) {
  const current = getDraft(key)
  return current === sending.get(key) ? empty : current
}

export function setDraft(key: string, change: Partial<Draft>) {
  const next = { ...editableDraft(key), ...change }
  delete next.offset
  if (!next.text && !next.images.length && next.replyTo === undefined && !next.poll && !next.project) drafts.delete(key)
  else drafts.set(key, next)
  notify(key)
}
export const getDraft = (key: string): Draft => drafts.get(key) ?? empty
export function suspendDrafts(account: number, messages?: Message[]) {
  storage?.write(recovery.checkpoint(account, drafts, forms, 30 * 60 * 1000, messages))
  recovery.suspend(account, drafts, forms, messages)
  resetDrafts()
}

export const keepDraftsForConsent = recovery.retainFor

// Temporary forms (such as a report) should never put their content in a checkpoint.
let localEdits = 0
export function useUnsavedInput(active: boolean) {
  useEffect(() => {
    if (!active) return
    localEdits++
    return () => { localEdits-- }
  }, [active])
}

// Only check on exit, after flushing. A disabled, full or expired tab store is
// no protection, even for text that would normally survive a reload.
function missingEdits(account: number, raw: string | null) {
  if (localEdits || sending.size) return true
  if (!drafts.size && !forms.size && !unsent.length) return false
  const saved = new Map<string, Draft>()
  const writing = new Map<string, unknown>()
  const messages: Message[] = []
  if (raw) recovery.resume(account, raw, saved, writing, messages)
  for (const [key, draft] of drafts) {
    if (draft.project || draft.images.length || ((draft.text || draft.poll) && !saved.has(key))) return true
  }
  for (const key of forms.keys()) if (!writing.has(key)) return true
  return messages.length < unsent.length
}

/** Returns messages without a confirmation from before a reload. */
export function restoreDrafts(
  account: number, delivered?: Message[], raw?: string | null, hasUploads = () => false
): Message[] {
  const messages: Message[] = []
  if (raw && !recovery.resume(account, raw, drafts, forms, messages)) storage?.write(null)
  owner = account
  stopWatching?.()
  stopWatching = storage?.onHide(flush, value => hasUploads() || missingEdits(account, value))
  if (recovery.restore(account, drafts, forms, delivered)) {
    // Received chat acknowledgements may have changed what should survive a reload.
    storage?.write(recovery.checkpoint(account, drafts, forms))
    // After a new sign-in the text is already back in the composer.
    return []
  }
  const known = new Set(delivered?.map(message => message.id))
  return messages.filter(message => !known.has(message.id))
}

export function clearDrafts() {
  storage?.write(null)
  recovery.discard()
  resetDrafts()
}

export function forgetDrafts() {
  storage?.write(null)
  recovery.discard(true)
  resetDrafts()
}

function resetDrafts() {
  clearTimeout(timer)
  timer = undefined
  owner = undefined
  stopWatching?.()
  stopWatching = undefined
  drafts.clear()
  sending.clear()
  unsent = []
  forms.clear()
  for (const key of listeners.keys()) notify(key)
}

export const useDraft = (key: string) => useValue(key, () => editableDraft(key))
export const useSending = (key: string) => useValue(key, () => sending.has(key))
export const useDraftField = <K extends keyof Draft>(key: string, field: K) => useValue(key, () => editableDraft(key)[field])

/** The lock follows the draft across navigation. A late response cannot clear a new draft or session. */
export async function submitDraft(key: string, send: (draft: Draft) => Promise<SaveResult>, offset?: number) {
  let draft = drafts.get(key)
  if (!draft || sending.has(key)) return
  if (offset !== undefined && draft.offset === undefined) {
    draft = { ...draft, offset }
    drafts.set(key, draft)
  }
  sending.set(key, draft)
  notify(key)
  let delivered = false
  try {
    const result = await send(draft)
    if (sending.get(key) !== draft) return
    if (result.ok) {
      delivered = true
      const current = drafts.get(key)
      if (current === draft) drafts.delete(key)
      else if (current) {
        // Typing can move an attachment while its original position is being saved.
        // Match by upload ID so it cannot accompany the next comment as well.
        const sent = new Set(draft.images.map(file => file.id))
        setDraft(key, {
          images: current.images.filter(file => !sent.has(file.id)),
          ...(draft.poll && current.poll === draft.poll && { poll: undefined }),
          ...(draft.replyTo !== undefined && current.replyTo === draft.replyTo && { replyTo: undefined })
        })
      }
    }
    return result
  } finally {
    if (sending.get(key) === draft) {
      const current = drafts.get(key)
      if (!delivered && current !== draft) {
        // The composer cannot attach a second upload or poll during a send.
        // Preserve any follow-up typing after the original on failure.
        drafts.set(key, current?.text ? { ...draft, text: [draft.text, current.text].filter(Boolean).join('\n\n') } : draft)
      }
      sending.delete(key)
      notify(key)
      if (!drafts.has(key)) flush()
    }
  }
}

/** Keep edited values only. Untouched forms follow updates from other clients. */
const forms = new Map<string, unknown>()
export function useFormDraft<T>(key: string, initial: T) {
  const saved = useValue(key, () => forms.get(key) as T | undefined)
  const set = useCallback((change: SetStateAction<T>) => {
    const current = (forms.get(key) as T | undefined) ?? initial
    forms.set(key, typeof change === 'function' ? (change as (previous: T) => T)(current) : change)
    notify(key)
  }, [key, initial])
  const clear = useCallback(() => { forms.delete(key); notify(key); flush() }, [key])
  return [saved ?? initial, set, clear] as const
}
