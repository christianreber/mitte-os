import { statusOrder } from './tasks.ts'
import type { Profile, Project, Release, Task } from './types.ts'

export const releaseStatuses: Record<string, string> = {
  geplant: 'Geplant', entwicklung: 'In Entwicklung', pausiert: 'Pausiert', veroeffentlicht: 'Veröffentlicht'
}
export const canPlan = (project: Project, profile: Pick<Profile, 'verwaltung' | 'name'>) =>
  profile.verwaltung || project.person === profile.name

export const orderedReleases = (project?: Project) =>
  [...(project?.releases ?? [])].sort((a, b) => a.version.localeCompare(b.version, 'de', { numeric: true }))

export function roadmap(project: Project, tasks: Task[]) {
  const releases = orderedReleases(project)
  const options = releases.length
    ? [{ value: '', label: 'Ohne Release' }, ...releases.map(release => ({ value: release.id, label: release.version }))]
    : []
  const byRelease = new Map(releases.map(release => [release.id, { release, tasks: [] as Task[] }]))
  const backlog: { release: undefined; tasks: Task[] } = { release: undefined, tasks: [] }
  for (const task of tasks) {
    if (task.projekt !== project.id || task.status === 'abgelehnt') continue
    const group = byRelease.get(task.release ?? '')
    if (group) group.tasks.push(task)
    else if (!task.fertig) backlog.tasks.push(task)
  }
  const groups = [...byRelease.values(), backlog].map(group => ({
    ...group, done: group.tasks.filter(task => task.fertig).length,
    tasks: group.tasks.sort((a, b) => statusOrder.indexOf(a.status) - statusOrder.indexOf(b.status))
  }))
  return { groups, options }
}

export function prepareRelease(draft: Release): Release {
  return { ...draft, version: 'v' + draft.version.trim().replace(/^v/i, ''), titel: draft.titel.trim(), ziel: draft.ziel.trim(), datum: draft.datum.trim() }
}

export function releaseProblem(release: Release, project: Project) {
  if (!/^v\d{1,4}(?:\.\d{1,4}){1,3}$/.test(release.version)) return 'Gib eine Version wie v0.4 oder v0.4.1 ein.'
  if (!release.titel || release.titel.length > 80) return 'Gib dem Release einen Namen mit bis zu 80 Zeichen.'
  if (release.ziel.length > 500) return 'Das Ziel darf höchstens 500 Zeichen lang sein.'
  if (!Object.hasOwn(releaseStatuses, release.status)) return 'Wähle einen Status.'
  const date = release.datum && new Date(release.datum + 'T12:00:00Z')
  if (release.datum && (!date || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== release.datum)) {
    return 'Gib ein gültiges Datum im Format JJJJ-MM-TT ein.'
  }
  const others = (project.releases ?? []).filter(entry => entry.id !== release.id)
  if (others.some(entry => entry.version === release.version)) return 'Diese Version gibt es in diesem Projekt schon.'
  if (others.length >= 100) return 'Dieses Projekt hat bereits 100 Releases.'
}

/** Release IDs, array positions (reporting) and references on existing tasks must survive renames. */
export function applyRelease(project: Project, base: Release | undefined, draft: Release): Project | null {
  const next = prepareRelease(draft)
  if (releaseProblem(next, project)) return null
  const releases = project.releases ?? []
  const current = releases.find(entry => entry.id === next.id)
  if (!current) return base ? null : { ...project, releases: [...releases, next] }
  const matches = (entry?: Release) => entry && (Object.keys(next) as (keyof Release)[]).every(key => entry[key] === current[key])
  if (matches(next)) return project
  if (!matches(base)) return null
  return { ...project, releases: releases.map(entry => entry === current ? { ...current, ...next } : entry) }
}

export function moveTask(task: Task, project: Project, previous: string, release: string): Task | null {
  if (task.projekt !== project.id || task.status === 'abgelehnt') return null
  if (release && !project.releases?.some(entry => entry.id === release)) return null
  if ((task.release ?? '') === release) return task
  return (task.release ?? '') === previous ? { ...task, release } : null
}
