import type { Project } from './types.ts'

// Snapshot sections are immutable. Reuse one lookup per array, including during
// unrelated updates, without keeping old workspaces or signed-out members alive.
const indexes = new WeakMap<Project[], Map<string, Project>>()

export function projectById(projects: Project[], id?: string) {
  if (!id) return
  let index = indexes.get(projects)
  if (!index) {
    index = new Map(projects.map(project => [project.id, project]))
    indexes.set(projects, index)
  }
  return index.get(id)
}
