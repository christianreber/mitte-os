export type Engineer = { id: string; name: string }
export type Variant = 'original' | 'basis'
export type Device = 'mobile' | 'desktop'

type Decision = { status: 'approved' | 'changes'; author: string; at: string }
type Build = { status: 'building' | 'ready' | 'failed'; checksum?: string }
export type Channel = {
  revision: number
  current?: { candidateCommit: string; variant: Variant; at: string }
  history: { action: 'deploy' | 'rollback'; candidateCommit: string; at: string }[]
}

export type ModelConnection = {
  status: 'disconnected' | 'connected' | 'expired'
  revision: number
  expiresAt?: string
  remainingMs?: number
  maxRequests: number
}

export type Session = {
  id: string
  parentId?: string
  title: string
  status: 'planned' | 'queued' | 'running' | 'stopping' | 'stopped' | 'interrupted' | 'failed' | 'completed'
  owned: boolean
  updatedAt: string
  baseCommit: string
  candidateCommit?: string
  variant?: Variant
  build?: Build
  review?: Decision
  mayDeploy?: boolean
  active?: boolean
}

export type Development = {
  sessions: Session[]
  viewer: Engineer
  reviewers: Engineer[]
  baseCommit: string
  branch?: string
  quickStart?: boolean
  provider: string
  timeoutSeconds: number
  connection?: ModelConnection
  channel?: Channel
}

export type Detail = Session & {
  previous?: { id: string; prompt: string; status: Session['status']; preview?: string }[]
  prompt?: string
  plan?: string
  events: { id: number; message: string }[]
  patch?: string
  tests?: string[]
  preview?: string
  sharedWith?: string[]
  comments: { author: string; text: string }[]
  modelRequests?: number
  decisions?: Decision[]
  reviewGrant?: string
}

type Release = { candidateCommit: string; checksum: string; channelRevision: number }
type Task = { prompt: string; baseCommit: string; variant: Variant; parentId?: string }
export type Command =
  | Task
  | (Task & { action: 'start'; connectionRevision: number; connectTestModel: boolean })
  | { action: 'connect' | 'disconnect'; connectionRevision: number }
  | { action: 'approve'; connectionRevision?: number }
  | { action: 'stop' }
  | { action: 'share' | 'revoke'; reviewerId: string; candidateCommit: string }
  | { action: 'comment'; text: string; candidateCommit: string }
  | { action: 'build' | 'cancelBuild'; candidateCommit: string }
  | ({ action: 'approveReview' | 'requestChanges'; reviewGrant: string } & Release)
  | ({ action: 'deploy' | 'rollback' } & Release)

export const isSessionId = (id: string) => typeof id === 'string' && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(id)
export const isActive = ({ status }: Session) => ['queued', 'running', 'stopping'].includes(status)
export const isUpdating = (session: Session) => isActive(session) || session.build?.status === 'building'

// Translate each server TTL once. The phone's clock may differ from the
// manager's, and reusing a relative TTL on every render would extend it.
export function currentConnection(connection: ModelConnection | undefined, now: number) {
  if (connection?.status !== 'connected') return connection
  if (connection.remainingMs !== undefined) {
    const { remainingMs, ...grant } = connection
    if (!Number.isFinite(remainingMs) || remainingMs <= 0) return { ...grant, status: 'expired' as const }
    return { ...grant, expiresAt: new Date(now + Math.min(remainingMs, 15 * 60_000)).toISOString() }
  }
  if (Date.parse(connection.expiresAt ?? '') > now) return connection
  return { ...connection, status: 'expired' as const }
}

export function approval(connection?: ModelConnection): Command | null {
  // Older rehearsal services have no connection controls.
  if (connection === undefined) return { action: 'approve' }
  if (connection.status !== 'connected' || !Number.isSafeInteger(connection.revision)) return null
  return { action: 'approve', connectionRevision: connection.revision }
}

// Only known changes are interactive. Never run candidate code in the workspace.
export const proposedLabel = (variant: Variant, baseCommit: string) =>
  variant === 'basis' ? 'Basis ' + baseCommit.slice(0, 10) : 'Ausgangscommit ' + baseCommit.slice(0, 7)

export const hasCommitPreview = ({ preview, baseCommit, variant = 'original' }: Pick<Detail, 'preview' | 'baseCommit' | 'variant'>) =>
  preview === proposedLabel(variant, baseCommit)

export function release(channel: Channel, session: Session): Release | null {
  const { candidateCommit, build } = session
  if (session.status !== 'completed' || !candidateCommit || build?.status !== 'ready' || !build.checksum) return null
  return { candidateCommit, checksum: build.checksum, channelRevision: channel.revision }
}

export function deployment(channel: Channel, session: Session) {
  const version = release(channel, session)
  if (!session.owned || !version) return null
  if (session.active) return channel.current?.candidateCommit === version.candidateCommit ? { action: 'rollback' as const, ...version } : null
  return session.mayDeploy ? { action: 'deploy' as const, ...version } : null
}

export const statusLabel = {
  planned: 'Freigabe offen', queued: 'Wartet', running: 'Läuft', stopping: 'Wird gestoppt',
  stopped: 'Gestoppt', interrupted: 'Unterbrochen', failed: 'Fehlgeschlagen', completed: 'Abgeschlossen'
} satisfies Record<Session['status'], string>

// A retry after a lost response must refer to the same operation. An edit or
// a different candidate is a new intent, even if the request path is unchanged.
export function operation(command: Command, previous: { key: string; id: string } | null, create: () => string) {
  const key = JSON.stringify(command)
  return previous?.key === key ? previous : { key, id: create() }
}

// Keep the plan-only path for older managers. Never turn an expired grant
// into an implicit reconnect after the user has seen the connected state.
export function taskCommand(project: Development, task: Task, plan: boolean): Command {
  const grant = project.connection
  if (plan || !project.quickStart || !grant) return task
  return { ...task, action: 'start', connectionRevision: grant.revision, connectTestModel: grant.status !== 'connected' }
}

export function suggestedVariant(prompt: string, fallback: Variant): Variant {
  const basis = /\b(basis|zehn|10)\b/i.test(prompt)
  const original = /\b(ausgangscommit|sieben|7)\b/i.test(prompt)
  return basis === original ? fallback : basis ? 'basis' : 'original'
}
