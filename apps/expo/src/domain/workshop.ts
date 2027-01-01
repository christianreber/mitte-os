import type { Profile, Task } from './types.ts'

export const agents = ['Codex', 'Claude Code', 'Pi', 'Gemini'] as const
export const connections = ['subscription', 'key', 'local'] as const
export type Agent = typeof agents[number]
export type Connection = typeof connections[number]
export const connectionLabel: Record<Connection, string> = { subscription: 'Eigenes Abo', key: 'API-Schlüssel', local: 'Lokal · MCP' }
export type Layout = 'compact' | 'detail'
export type Output = {
  example: 'profile' | 'task'
  layout: Layout
  summary: string
}
export const testCases = ['normal', 'long', 'missing', 'toggle'] as const
export type TestCase = typeof testCases[number]
export type Note = { author: number; text: string; verdict?: 'pass' | 'revise'; testCase?: TestCase }
export type Proposal = {
  id: string
  author: number
  agent: Agent
  title: string
  version: number
  branch: string
  parent?: string
  source: string
  output: Output
  shared: boolean
  notes: Note[]
}
export type Push = { proposal: string; author: number; reason: string; target: string }
export type Work = { source: string; proposals: Proposal[]; push?: Push }
export type Workshop = {
  base: string
  preference?: { agent: Agent; connection: Connection }
  members: Record<string, number[]>
  tasks: Record<string, Work>
}
export type WorkshopCommand =
  | { kind: 'derive'; question: string; decision: number; id: string; title: string }
  | { kind: 'attach'; task: string; project: string; title?: string }
  | { kind: 'participate'; project: string; join: boolean }
  | { kind: 'run'; task: string; id: string; source: string; agent: Agent; connection: Connection; prompt: string;
      title: string; parent?: string; variant: boolean; layout: Layout }
  | { kind: 'share'; task: string; proposal: string; title?: string }
  | { kind: 'review'; task: string; proposal: string; text: string; verdict?: Note['verdict']; testCase?: TestCase }
  | { kind: 'push'; task: string; proposal: string; reason: string }

export const canSelect = (task: Task, profile: Pick<Profile, 'name' | 'verwaltung'>) =>
  profile.verwaltung || task.erstelltVon === profile.name || task.person === profile.name

export function testLabel(example: Output['example'], testCase: TestCase) {
  switch (testCase) {
    case 'normal': return 'Standard'
    case 'long': return example === 'profile' ? 'Langer Name' : 'Langer Titel'
    case 'missing': return example === 'profile' ? 'Ohne Foto' : 'Nicht zugeteilt'
    case 'toggle': return 'Menü öffnen und schließen'
  }
}

export const isCurrent = (work: Work, item: Proposal) => work.source === item.source &&
  !work.proposals.some(p => p.shared && p.branch === item.branch && p.version > item.version)

export function reviewState(item: Proposal) {
  const tests = item.notes.filter(n => n.verdict && n.testCase)
  return tests.some(n => n.verdict === 'revise') ? 'revise' : tests.length ? 'pass' : 'untested'
}

export function canPush(work: Work, item: Proposal) {
  return !work.push && item.shared && isCurrent(work, item) && reviewState(item) === 'pass'
}

/** A mention opens a private draft. It never dispatches a job or posts a comment. */
export function parseAssignment(text: string) {
  const match = /^\s*@\s*mitte(?=\s|$)\s*(?:(codex|claude(?: code)?|pi|gemini)(?=\s|$)\s*)?([\s\S]*)$/i.exec(text)
  if (!match) return
  const name = match[1]?.toLowerCase()
  const agent = agents.find(a => a.toLowerCase() === name) ?? (name === 'claude' ? 'Claude Code' : 'Codex')
  return { agent, prompt: match[2]!.trim() }
}
