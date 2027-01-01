import type { Profile, Project, WorkspaceData } from './types.ts'

export const planned = 4
type Fields = Pick<Project, 'titel' | 'ziel' | 'team' | 'person' | 'phase' | 'symbol' | 'frage'>
export type ProjectDraft = { id: string; base?: Fields; fields: Fields }
const keys = ['titel', 'ziel', 'team', 'person', 'phase', 'symbol', 'frage'] as const

export function startProjectDraft(id: string, current?: Project, defaults?: Pick<Project, 'team' | 'frage'>): ProjectDraft {
  if (!current) return { id, fields: { titel: '', ziel: '', team: defaults?.team ?? '', person: '', phase: planned, ...(defaults?.frage && { frage: defaults.frage }) } }
  const base = {
    titel: current.titel, ziel: current.ziel, team: current.team, person: current.person,
    phase: current.phase, symbol: current.symbol, frage: current.frage
  }
  return { id, base, fields: base }
}

/** Reapply edits to the latest snapshot without overwriting concurrent changes or dropping releases, symbols or unknown fields. */
export function applyProjectDraft(draft: ProjectDraft, current?: Project): Project | null {
  const fields = { ...draft.fields, titel: draft.fields.titel.trim() }
  if (!current) return draft.base ? null : { id: draft.id, ...fields }
  if (current.id !== draft.id) return null
  const { base } = draft
  // A retry can see a project created by an earlier request whose response was lost.
  if (!base) return keys.every(key => current[key] === fields[key]) ? current : null
  let next = current
  for (const key of keys) {
    if (fields[key] === base[key] || fields[key] === current[key]) continue
    if (current[key] !== base[key]) return null
    next = { ...next, [key]: fields[key] }
  }
  return next
}

export function projectProblem(
  next: Project, current: Project | undefined, data: Pick<WorkspaceData, 'teams' | 'konten'>, profile: Pick<Profile, 'name' | 'verwaltung'>
) {
  if (!next.titel.trim() || next.titel.trim().length > 60) return 'Gib einen Projektnamen mit maximal 60 Zeichen ein.'
  if (current?.team && !profile.verwaltung && current.team !== next.team) return 'Du kannst das Team nicht wechseln.'
  const team = data.teams.find(entry => entry.id === next.team)
  if (next.team && (!team || (!profile.verwaltung && !team.mitglieder.includes(profile.name)))) return 'Wähle ein verfügbares Team.'
  // Older projects without a lead may still keep their current status while editing the description.
  if (current && next.phase === current.phase && next.team === current.team && next.person === current.person) return
  const active = data.konten.some(entry => entry.name === next.person && entry.status === 'aktiv')
  if (next.phase !== planned && (!team || !active)) return 'Wähle ein Team und eine verantwortliche Person oder behalte „Geplant“ bei.'
  if (next.person && !active && next.person !== current?.person) return 'Wähle eine aktive Person.'
}

/** After the user reviews a conflict, keep their edits on top of the new base for a second, explicit save. */
export function reviewProjectDraft(draft: ProjectDraft, latest: Project): ProjectDraft {
  const next = startProjectDraft(latest.id, latest)
  for (const key of keys) {
    if (draft.fields[key] !== draft.base?.[key]) next.fields = { ...next.fields, [key]: draft.fields[key] }
  }
  return next
}
