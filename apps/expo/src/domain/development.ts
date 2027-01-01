export type Engineer = { id: string; name: string }

export type ModelConnection = {
  status: 'disconnected' | 'connected' | 'expired'
  revision: number
  expiresAt?: string
  remainingMs?: number
  maxRequests: number
}

export type Session = {
  id: string
  title: string
  status: 'planned' | 'queued' | 'running' | 'stopping' | 'stopped' | 'interrupted' | 'failed' | 'completed'
  owned: boolean
  updatedAt: string
  baseCommit: string
  candidateCommit?: string
}

export type Development = {
  sessions: Session[]
  viewer: Engineer
  reviewers: Engineer[]
  baseCommit: string
  provider: string
  timeoutSeconds: number
  connection?: ModelConnection
}

export type Detail = Session & {
  prompt?: string
  plan?: string
  events: { id: number; message: string }[]
  patch?: string
  tests?: string[]
  preview?: string
  sharedWith?: string[]
  comments: { author: string; text: string }[]
  modelRequests?: number
}

export type Command =
  | { prompt: string; baseCommit: string }
  | { action: 'connect' | 'disconnect'; connectionRevision: number }
  | { action: 'approve'; connectionRevision?: number }
  | { action: 'stop' }
  | { action: 'share' | 'revoke'; reviewerId: string; candidateCommit: string }
  | { action: 'comment'; text: string; candidateCommit: string }

export const isSessionId = (id: string) => typeof id === 'string' && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(id)
export const isActive = ({ status }: Session) => ['queued', 'running', 'stopping'].includes(status)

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

// The pilot renders only this one known change using the trusted UI component.
export const hasCommitPreview = ({ preview, baseCommit }: Pick<Detail, 'preview' | 'baseCommit'>) =>
  preview === 'Ausgangscommit ' + baseCommit.slice(0, 7)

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
