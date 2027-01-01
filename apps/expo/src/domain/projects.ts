import type { Discussion, Project, WorkspaceData } from './types.ts'

export type Branch = { id: string; children: string[] }
export type Group = { id: string; name: string; threads: Branch[] }
export type ProjectPlan = {
  groups: Group[]
  origins: Record<string, string>
  participants: Record<string, number[]>
}
export type TeamPost = { id: string; person: string; inhalt: string; zeit: number }
export type ProjectPreview = {
  workshop?: import('./workshop.ts').Workshop
  plans: Record<string, ProjectPlan>
  rooms: Record<string, TeamPost[]>
  events: Record<string, string[]>
}
export type Move = { kind: 'thread' | 'chat'; id: string; target: string; before?: string }
export type PlanChange =
  | { kind: 'section'; id: string; name: string }
  | { kind: 'add'; id: string; parent: string }
  | { kind: 'invite'; id: string; accounts: number[] }
  | Move

export const unfiled = 'unfiled'
export const emptyPlan = (): ProjectPlan => ({ groups: [], origins: {}, participants: {} })
export function projectPlan(project: string, questions: Discussion[], stored?: ProjectPlan): ProjectPlan {
  const { groups, origins, participants } = stored ?? emptyPlan()
  const known = new Set(groups.flatMap(g => g.threads.flatMap(t => [t.id, ...t.children])))
  const missing = questions.filter(q => q.projekt === project && !q.vorstellung && !known.has(q.id))
  const result = groups.map(g => ({ ...g, threads: g.threads.map(t => ({ id: t.id, children: [...t.children] })) }))
  if (!result.some(g => g.id === unfiled)) result.push({ id: unfiled, name: 'Ohne Abschnitt', threads: [] })
  result.find(g => g.id === unfiled)!.threads.push(...missing.map(q => ({ id: q.id, children: [] })))
  return { groups: result, origins: { ...origins }, participants: { ...participants } }
}

export function position(plan: ProjectPlan, id: string) {
  for (const group of plan.groups) {
    for (const thread of group.threads) {
      if (thread.id === id || thread.children.includes(id)) return { group, thread, child: thread.id !== id }
    }
  }
}

export function mayOrganize(project: Project, data: WorkspaceData, profile: {name: string; verwaltung: boolean; eigeneProjekte?: string[]}) {
  if (profile.verwaltung) return true
  return project.team
    ? !!data.teams.find(team => team.id === project.team)?.mitglieder.includes(profile.name)
    : !!profile.eigeneProjekte?.includes(project.id)
}

// IDs never change when moving a thread. Replies and task links stay on their original question.
export function updatePlan(source: ProjectPlan, change: PlanChange): ProjectPlan | null {
  const plan = projectPlan('', [], source)
  const { id } = change
  const threads = plan.groups.flatMap(g => g.threads)
  if (change.kind === 'section') {
    const name = change.name.trim().normalize('NFC')
    if (!name || name.length > 60 || id === unfiled || /[\p{Cc}]/u.test(name) ||
      plan.groups.some(g => g.id !== id && g.name.toLowerCase() === name.toLowerCase())) return null
    const group = plan.groups.find(g => g.id === id)
    if (group) group.name = name
    else plan.groups.splice(plan.groups.length - 1, 0, { id, name, threads: [] })
    return plan
  }
  if (change.kind === 'add') {
    const parent = threads.find(t => t.id === change.parent)
    if (!parent || position(plan, id)) return null
    parent.children.push(id)
    plan.origins[id] = parent.id
    return plan
  }
  const current = position(plan, id)
  if (!current) return null
  if (change.kind === 'invite') {
    plan.participants[id] = [...new Set([...(plan.participants[id] ?? []), ...change.accounts])]
    return plan
  }
  if (id === change.before) return null
  if (change.kind === 'thread') {
    const target = plan.groups.find(g => g.id === change.target)
    if (!target || current.child) return null
    current.group.threads.splice(current.group.threads.indexOf(current.thread), 1)
    const index = change.before ? target.threads.findIndex(t => t.id === change.before) : target.threads.length
    if (index < 0) return null
    target.threads.splice(index, 0, current.thread)
  } else {
    const target = threads.find(t => t.id === change.target)
    if (!target || !current.child) return null
    current.thread.children.splice(current.thread.children.indexOf(id), 1)
    const index = change.before ? target.children.indexOf(change.before) : target.children.length
    if (index < 0) return null
    target.children.splice(index, 0, id)
  }
  return plan
}
