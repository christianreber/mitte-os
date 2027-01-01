import type { Profile, Team, WorkspaceData } from './types.ts'

type Actor = Pick<Profile, 'name' | 'verwaltung'>
export const canEditTeam = (team: Team, profile: Actor) => profile.verwaltung || team.mitglieder.includes(profile.name)

export function teamProblem(team: Team, current: Team | undefined, data: Pick<WorkspaceData, 'teams' | 'konten'>, profile: Actor) {
  const name = team.name.trim()
  if (!name || name.length > 48) return 'Gib dem Team einen Namen mit höchstens 48 Zeichen.'
  if (data.teams.some(other => other.id !== team.id && other.name.toLowerCase() === name.toLowerCase())) {
    return 'Diesen Teamnamen gibt es schon.'
  }
  if (!team.mitglieder.length) return 'Wähle mindestens ein Mitglied aus.'
  if (!canEditTeam(current ?? team, profile)) return current ? 'Du kannst dieses Team nicht mehr bearbeiten.' : 'Wähle auch dich selbst für das neue Team aus.'
  if (team.mitglieder.some(name => !current?.mitglieder.includes(name) && !data.konten.some(member => member.name === name && member.status === 'aktiv'))) {
    return 'Wähle nur aktive Mitglieder aus.'
  }
}

/** A rename and a membership edit can be combined. Never silently change who will have access. */
export function applyTeamDraft(base: Team | undefined, draft: Team, current?: Team): Team | null {
  const next = { ...draft, name: draft.name.trim() }
  if (!current) return base ? null : next
  const same = (a: string[], b: string[]) => a.length === b.length && a.every(member => b.includes(member))
  if (next.id !== current.id) return null
  if (current.name === next.name && same(current.mitglieder, next.mitglieder)) return current
  if (!base || base.id !== current.id) return null
  if (base.name !== current.name && base.name !== next.name && current.name !== next.name) return null
  if (!same(base.mitglieder, current.mitglieder) && !same(base.mitglieder, next.mitglieder) && !same(current.mitglieder, next.mitglieder)) return null
  return {
    ...current, name: base.name === next.name ? current.name : next.name,
    mitglieder: same(base.mitglieder, next.mitglieder) ? current.mitglieder : next.mitglieder
  }
}
