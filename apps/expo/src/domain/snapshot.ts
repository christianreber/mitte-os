import { sections } from './types.ts'
import type { DeltaSnapshot, Entry, Section, Snapshot, WorkspaceData } from './types.ts'

/**
 * Fills the bare ids of a delta from the previous snapshot. Returns null when
 * the delta does not fit, in which case the caller has to load everything.
 */
export function mergeSnapshot(previous: Snapshot | null, next: DeltaSnapshot): Snapshot | null {
  if (next.basis === undefined) return next as Snapshot
  if (!previous || previous.version !== next.basis || previous.profil.id !== next.profil.id) return null
  const data = { ...next.daten } as unknown as Record<Section, Entry[]>
  for (const section of sections) {
    const old: Entry[] = previous.daten[section]
    const incoming = next.daten[section] as (Entry | string)[]
    if (incoming.length === old.length && incoming.every((id, i) => {
      if (id !== old[i]!.id) return false
      const key = section + '/' + id
      return previous.fassungen[key] === next.fassungen[key]
    })) {
      data[section] = old
      continue
    }
    const known = new Map(old.map(entry => [entry.id, entry]))
    const merged: Entry[] = []
    for (const value of incoming) {
      if (typeof value !== 'string') {
        merged.push(value)
        continue
      }
      const entry = known.get(value)
      const key = `${section}/${value}`
      if (!entry || previous.fassungen[key] !== next.fassungen[key]) return null
      merged.push(entry)
    }
    data[section] = merged
  }
  // The protocol sends the entire member list even for a single new message.
  const members = previous.daten.konten
  const merged = data as unknown as WorkspaceData
  if (members.length === merged.konten.length && JSON.stringify(members) === JSON.stringify(merged.konten)) merged.konten = members
  return { ...next, daten: merged }
}

export type OverlayState = 'sending' | 'confirmed' | 'failed'
/** A local change that is not part of the latest server snapshot yet. */
export type Overlay = { section: Section; value: Entry; revision: number; state: OverlayState; error?: string }

export function applyOverlays(data: WorkspaceData, overlays: Iterable<Overlay>): WorkspaceData {
  // The latest overlay wins without repeatedly searching and copying a long list.
  const changes = new Map<Section, Map<string, Entry>>()
  for (const { section, value } of overlays) {
    if (!changes.has(section)) changes.set(section, new Map())
    changes.get(section)!.set(value.id, value)
  }
  if (!changes.size) return data
  const result = { ...data } as unknown as Record<Section, Entry[]>
  for (const [section, updates] of changes) {
    const list = result[section].map(entry => {
      const replacement = updates.get(entry.id)
      updates.delete(entry.id)
      return replacement ?? entry
    })
    // Messages are ordered by age, every other list starts with the newest entry.
    if (!updates.size) result[section] = list
    else if (section === 'nachrichten') result[section] = list.concat([...updates.values()])
    else result[section] = [...updates.values()].reverse().concat(list)
  }
  return result as unknown as WorkspaceData
}

/** Confirmed changes disappear as soon as the snapshot contains them. */
export function isCovered(overlay: Overlay, snapshot: Snapshot): boolean {
  return overlay.state === 'confirmed' &&
    (snapshot.fassungen[`${overlay.section}/${overlay.value.id}`] ?? 0) >= overlay.revision
}
