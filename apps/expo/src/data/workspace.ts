import { useSyncExternalStore } from 'react'

import { applyOverlays, isCovered, mergeSnapshot } from '@/domain/snapshot'
import type { Overlay } from '@/domain/snapshot'
import type { DeltaSnapshot, Entries, Entry, Profile, Section, Snapshot, WorkspaceData } from '@/domain/types'

import { connectionError, request, writeError } from './http'

export type ConsentAccount = { id: number; mail: string }
export type WorkspaceState =
  | { phase: 'loading' }
  | { phase: 'signedOut' }
  | { phase: 'consent'; account: ConsentAccount }
  | { phase: 'unreachable' }
  | { phase: 'ready'; data: WorkspaceData; profile: Profile; offline: boolean; pending: ReadonlyMap<string, Overlay> }

export type Upload = { id: string; format: string; inhalt: string }
export type SaveResult = { ok: true } | { ok: false; message: string }

let state: WorkspaceState = { phase: 'loading' }
let snapshot: Snapshot | null = null
let offline = false
/** Incremented on every sign-out, so late answers of the previous account are dropped. */
let generation = 0
const confirmed = new Map<string, Overlay>()
const pending = new Map<string, Overlay>()
const uploads = new Map<string, Upload[]>()
const queues = new Map<string, Promise<unknown>>()
const listeners = new Set<() => void>()

const keyOf = (section: Section, id: string) => `${section}/${id}`

function setState(next: WorkspaceState) {
  state = next
  for (const listener of listeners) listener()
}

function publish() {
  if (!snapshot) return
  setState({
    phase: 'ready',
    data: applyOverlays(snapshot.daten, [...confirmed.values(), ...pending.values()]),
    profile: snapshot.profil,
    offline,
    pending: new Map(pending)
  })
}

function reset(next: WorkspaceState) {
  generation++
  snapshot = null
  offline = false
  for (const map of [confirmed, pending, uploads, queues]) map.clear()
  setState(next)
}
export const signedOut = () => reset({ phase: 'signedOut' })

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export const getWorkspace = () => state
export const useWorkspaceState = () => useSyncExternalStore(subscribe, getWorkspace, getWorkspace)

/** Only for screens below the session gate. */
export function useWorkspace() {
  const current = useWorkspaceState()
  if (current.phase !== 'ready') throw new Error('The workspace is only available after signing in.')
  return current
}

let running: Promise<void> | null = null
/** Joins a running request. After a conflict `fresh` waits for it and asks again. */
export async function synchronize(fresh = false): Promise<void> {
  if (running && fresh) await running
  running ??= load(false).finally(() => { running = null })
  return running
}

async function load(everything: boolean): Promise<void> {
  const started = generation
  const known = everything ? null : snapshot
  const query = known
    ? `?seit=${known.version}&abgleich=1&privat=${known.profil.persoenlich?.stand ?? 0}`
    : '?abgleich=1'
  try {
    const response = await request(`/api/stand${query}`, { account: snapshot?.profil.id })
    if (started !== generation) return
    if (response.status === 401) return signedOut()
    if (response.status === 412) {
      const { nurKonto: account } = await response.json() as { nurKonto?: ConsentAccount }
      if (!account) throw new Error('The account is not accessible.')
      return reset({ phase: 'consent', account })
    }
    if (response.status !== 204) {
      if (!response.ok) throw new Error(`Unexpected status ${response.status}`)
      const merged = mergeSnapshot(known, await response.json() as DeltaSnapshot)
      if (started !== generation) return
      if (!merged) return await load(true)
      snapshot = merged
      for (const [key, overlay] of confirmed) if (isCovered(overlay, merged)) confirmed.delete(key)
      offline = false
      return publish()
    }
    if (offline) {
      offline = false
      publish()
    }
  } catch {
    if (started !== generation) return
    offline = true
    if (snapshot) publish()
    else setState({ phase: 'unreachable' })
  }
}

type BaseEntry = { value: Entry | undefined; revision: number }
function baseOf(section: Section, id: string): BaseEntry {
  const key = keyOf(section, id)
  const revision = snapshot?.fassungen[key] ?? 0
  const overlay = confirmed.get(key)
  if (overlay && overlay.revision >= revision) return overlay
  return { value: (snapshot?.daten[section] as Entry[] | undefined)?.find(entry => entry.id === id), revision }
}

/** Reports name the revision that the person has seen. */
export const revisionOf = (section: Section, id: string) => baseOf(section, id).revision

type SaveOptions = {
  images?: Upload[]
  /** Chat messages stay visible after an error and can be sent again. */
  keepFailed?: boolean
}
type TimeCorrection = [field: string, index: number, before: number, after: number]
type SaveAnswer = {
  fassungen: Record<string, number>
  nummern: Record<string, number>
  zeiten?: Record<string, TimeCorrection[]>
}

/** The server assigns task numbers and times. Without them the next change to the entry would be refused. */
function withServerValues(value: Entry, answer: SaveAnswer, key: string): Entry {
  const copy = structuredClone(value) as Record<string, any>
  if (answer.nummern?.[value.id]) copy.nummer = answer.nummern[value.id]
  for (const [field, index, before, after] of answer.zeiten?.[key] ?? []) {
    const target = !field ? copy : field === 'hilfe' ? copy.hilfe : copy[field]?.[index]
    if (target?.zeit === before) target.zeit = after
  }
  return copy as Entry
}

const conflictMessage = 'Der Stand hat sich geändert. Prüfe den aktuellen Eintrag vor einem weiteren Versuch.'

/**
 * Applies a change to the newest known version of an entry. After a conflict it
 * is applied again to the version from the server, so `change` has to describe
 * the wanted result and return null when it is no longer possible.
 */
export function save<S extends Section>(
  section: S, id: string, change: (current: Entries[S] | undefined) => Entries[S] | null, options: SaveOptions = {}
): Promise<SaveResult> {
  const key = keyOf(section, id)
  const started = generation
  const task = (queues.get(key) ?? Promise.resolve()).then(() =>
    started === generation ? transfer(section, id, change, options) : { ok: false as const, message: connectionError })
  queues.set(key, task)
  void task.finally(() => { if (queues.get(key) === task) queues.delete(key) })
  return task
}

async function transfer<S extends Section>(
  section: S, id: string, change: (current: Entries[S] | undefined) => Entries[S] | null, options: SaveOptions
): Promise<SaveResult> {
  const key = keyOf(section, id)
  const started = generation
  const fail = (message: string): SaveResult => {
    if (started === generation) {
      const overlay = pending.get(key)
      if (options.keepFailed && overlay) {
        pending.set(key, { ...overlay, state: 'failed', error: message })
      } else {
        pending.delete(key)
        uploads.delete(key)
      }
      publish()
    }
    return { ok: false, message }
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    const base = baseOf(section, id)
    const value = change(base.value as Entries[S] | undefined)
    if (!value) return fail(conflictMessage)
    if (value === base.value) {
      pending.delete(key)
      publish()
      return { ok: true }
    }
    const account = snapshot?.profil.id
    if (!account) return fail(connectionError)
    if (options.images) uploads.set(key, options.images)
    pending.set(key, { section, value, revision: base.revision, state: 'sending' })
    publish()
    let response: Response
    let answer: SaveAnswer | undefined
    try {
      response = await request('/api/stand', {
        method: 'PUT', account, timeout: options.images?.length ? 120_000 : undefined,
        json: { aenderungen: [{ bereich: section, wert: value, fassung: base.revision }], bilder: options.images ?? [] }
      })
      if (response.ok) answer = await response.json() as SaveAnswer
    } catch {
      return fail(connectionError)
    }
    if (started !== generation) return { ok: false, message: connectionError }
    if (answer) {
      const revision = answer.fassungen[key] ?? base.revision + 1
      confirmed.set(key, { section, value: withServerValues(value, answer, key), revision, state: 'confirmed' })
      pending.delete(key)
      uploads.delete(key)
      publish()
      void synchronize(true)
      return { ok: true }
    }
    if (response.status === 409) {
      await synchronize(true)
      if (started !== generation) return { ok: false, message: connectionError }
      // A lost answer to a new entry looks like a conflict although it was saved.
      if (!base.value && baseOf(section, id).value) {
        pending.delete(key)
        uploads.delete(key)
        publish()
        return { ok: true }
      }
      confirmed.delete(key)
      continue
    }
    const failed = fail(writeError(response))
    // Withdrawn consent and expired sessions change the whole app.
    if (response.status === 401 || response.status === 412) void synchronize(true)
    return failed
  }
  return fail(conflictMessage)
}

/** The server only knows an image once its entry is saved. Until then it is shown from memory. */
export function unsentImage(id: string): string | undefined {
  const image = [...uploads.values()].flat().find(upload => upload.id === id)
  return image && `data:${image.format};base64,${image.inhalt}`
}

export function retry(section: Section, id: string): Promise<SaveResult> {
  const key = keyOf(section, id)
  const overlay = pending.get(key)
  if (overlay?.state !== 'failed') return Promise.resolve({ ok: true })
  return save(section, id, current => (current ?? overlay.value) as never, { images: uploads.get(key), keepFailed: true })
}

export function discard(section: Section, id: string) {
  const key = keyOf(section, id)
  if (pending.get(key)?.state !== 'failed') return
  pending.delete(key)
  uploads.delete(key)
  publish()
}

type PersonalChange =
  | { art: 'gruppe'; start: string; anzahl: number }
  | { art: 'gelesen'; id: string; anzahl: number }
  | { art: 'post'; nummern: string[] }

/** Private read state. It never touches the shared entries. */
export async function savePersonal(change: PersonalChange): Promise<boolean> {
  const started = generation
  const account = snapshot?.profil.id
  if (!account) return false
  try {
    const response = await request('/api/persoenlich', { method: 'PUT', account, json: change })
    if (started !== generation) return false
    if (response.status === 401) {
      signedOut()
      return false
    }
    if (!response.ok) return false
    const personal = await response.json() as NonNullable<Profile['persoenlich']>
    if (started === generation && snapshot && (personal.stand ?? 0) >= (snapshot.profil.persoenlich?.stand ?? 0)) {
      snapshot = { ...snapshot, profil: { ...snapshot.profil, persoenlich: personal } }
      publish()
    }
    return true
  } catch {
    return false
  }
}
