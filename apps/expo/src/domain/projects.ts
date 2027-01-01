import { statusOrder } from './tasks.ts'
import type { Profile, Project, Task, Team, WorkspaceData } from './types.ts'

// Phase 4 was added after the original four phases. Keep planned projects above completed ones.
export const phaseNames = ['In Arbeit', 'Als Nächstes', 'Später', 'Abgeschlossen', 'Geplant']
const phaseOrder = [0, 1, 2, 4, 3]

export function projectDirectory(data: Pick<WorkspaceData, 'projekte' | 'teams' | 'aufgaben'>, search: string) {
  const teams = new Map(data.teams.map(team => [team.id, team.name]))
  const counts = new Map<string, { done: number; total: number }>()
  for (const task of data.aufgaben) {
    if (!task.projekt || task.status === 'abgelehnt') continue
    const count = counts.get(task.projekt) ?? { done: 0, total: 0 }
    count.total++
    if (task.status === 'fertig') count.done++
    counts.set(task.projekt, count)
  }
  const query = search.trim().toLocaleLowerCase('de')
  return data.projekte
    .filter(project => [project.titel, project.person, teams.get(project.team)].some(value => value?.toLocaleLowerCase('de').includes(query)))
    .sort((a, b) => phaseOrder.indexOf(a.phase) - phaseOrder.indexOf(b.phase))
    .map(project => ({
      project, team: teams.get(project.team), progress: counts.get(project.id)
    }))
}

export function projectTasks(tasks: Task[], id: string) {
  return tasks.filter(task => task.projekt === id && task.status !== 'abgelehnt')
    .sort((a, b) => statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status))
}

/** The server checks authorization again on save. A project lead need not be a team member. */
export function canEditProject(project: Project, teams: Team[], profile: Pick<Profile, 'name' | 'verwaltung' | 'eigeneProjekte'>) {
  if (profile.verwaltung) return true
  return project.team
    ? !!teams.find(team => team.id === project.team)?.mitglieder.includes(profile.name)
    : !!profile.eigeneProjekte?.includes(project.id)
}
