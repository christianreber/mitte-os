import type { Task, WorkspaceData } from './types.ts'

type Fields = Pick<Task, 'titel' | 'inhalt' | 'projekt' | 'release' | 'person' | 'status' | 'prioritaet' | 'hilfe' | 'umfrage'>
const keys = ['titel', 'inhalt', 'projekt', 'release', 'person', 'status', 'prioritaet', 'hilfe', 'umfrage'] as const
const same = (left: Fields, right: Fields, key: keyof Fields) => {
  if (key === 'release') return (left.release ?? '') === (right.release ?? '')
  if (key === 'hilfe' || key === 'umfrage') {
    // The server assigns the original help-request timestamp and may reorder JSON object keys.
    const normalize = (value: Fields[typeof key]) => value && Object.entries(value)
      .filter(([name]) => name !== 'zeit').sort(([a], [b]) => a.localeCompare(b))
    return JSON.stringify(normalize(left[key])) === JSON.stringify(normalize(right[key]))
  }
  return left[key] === right[key]
}

export function taskProblem(task: Task, current: Task | undefined, data: Pick<WorkspaceData, 'konten' | 'projekte'>) {
  if (!task.titel.trim() || task.titel.trim().length > 160) return 'Gib der Aufgabe einen Titel mit bis zu 160 Zeichen.'
  if (task.inhalt.length > 100000) return 'Die Beschreibung ist zu lang.'
  const project = data.projekte.find(entry => entry.id === task.projekt)
  if (task.projekt && !project) return 'Wähle ein verfügbares Projekt.'
  if (task.release && !project?.releases?.some(entry => entry.id === task.release)) return 'Wähle ein Release aus diesem Projekt.'
  const active = (name: string) => data.konten.some(entry => entry.name === name && entry.status === 'aktiv')
  if (task.status === 'arbeit' && !(current?.status === 'arbeit' && current.person === task.person) && !active(task.person)) {
    return 'Wähle für „In Arbeit“ eine aktive verantwortliche Person aus.'
  }
  if (task.person && task.person !== current?.person && !active(task.person)) return 'Wähle eine aktive verantwortliche Person.'
  if (task.hilfe?.kontakt && task.hilfe.kontakt !== current?.hilfe?.kontakt && !active(task.hilfe.kontakt)) return 'Wähle eine aktive Kontaktperson.'
}

/** Only reapply changed fields. A concurrent comment, moderation flag or reassignment must survive. */
export function applyTaskDraft(base: Task | undefined, draft: Task, current?: Task): Task | null {
  const next = { ...draft, titel: draft.titel.trim(), fertig: draft.status === 'fertig' }
  if (!current) return base ? null : next
  if (draft.id !== current.id || current.frage !== draft.frage || current.erstelltVon !== draft.erstelltVon) return null
  if (keys.every(key => same(current, next, key))) return current
  if (!base || base.id !== current.id) return null
  // The project and release are a single assignment. Moving it cannot discard someone else's plan.
  if ((['projekt', 'release'] as const).some(key => !same(next, base, key)) &&
      (['projekt', 'release'] as const).some(key => !same(current, base, key) && !same(current, next, key))) return null
  let result = current
  for (const key of keys) {
    if (same(base, next, key) || same(current, next, key)) continue
    if (!same(current, base, key) || (key === 'umfrage' && current.umfrage)) return null
    result = { ...result, [key]: next[key] }
  }
  if (result.hilfe && current.hilfe) result = { ...result, hilfe: { ...result.hilfe, zeit: current.hilfe.zeit } }
  return { ...result, fertig: result.status === 'fertig' }
}

export function reviewTaskDraft(base: Task, draft: Task, current: Task) {
  let next = current
  for (const key of keys) {
    if (!same(base, draft, key) && !(key === 'umfrage' && current.umfrage)) next = { ...next, [key]: draft[key] }
  }
  return next
}
