import { randomUUID } from 'expo-crypto'

import { projectPlan } from '@/domain/projects'
import type { PlanChange } from '@/domain/projects'

import { connectionError, request, writeError } from './http'
import { getWorkspace, save, synchronize, useWorkspace } from './workspace'
import type { SaveResult } from './workspace'

export function useProject(id: string) {
  const { data, profile } = useWorkspace()
  const project = data.projekte.find(p => p.id === id)
  const plan = projectPlan(id, data.fragen, profile.projektprobe?.plans[id])
  return { data, profile, project, plan }
}

type Command =
  | { kind: 'workshop'; request: string; command: import('@/domain/workshop').WorkshopCommand }
  | ({ project: string } & (Exclude<PlanChange, { kind: 'add' }> | { kind: 'create'; id: string; name: string; section?: string; parent?: string }))
  | { kind: 'post'; team: string; id: string; text: string }
  | { kind: 'meeting'; team: string; id: string; name: string; place: string; time: number }

export async function changeProject(command: Command): Promise<SaveResult> {
  const state = getWorkspace()
  if (state.phase !== 'ready' || !state.profile.projektprobe) return { ok: false, message: 'Nur in der lokalen Projektprobe verfügbar.' }
  try {
    const response = await request('/api/projektprobe', { method: 'PUT', account: state.profile.id, json: command })
    if (!response.ok) {
      if (response.status === 409) await synchronize(true)
      return { ok: false, message: writeError(response) }
    }
    await synchronize(true)
    return { ok: true }
  } catch {
    return { ok: false, message: connectionError }
  }
}

export function createProject(id: string, title: string, source?: string) {
  return save('projekte', id, current => current ?? {
    id, titel: title.trim(), ziel: '', phase: 4, team: '', person: '', ...(source && { frage: source })
  })
}

export function renameChat(id: string, title: string, previous: string) {
  return save('fragen', id, current => {
    if (!current || current.titel !== previous) return null
    if (title === previous) return current
    return { ...current, titel: title, bearbeitet: true }
  })
}

export function newId() { return randomUUID() }
