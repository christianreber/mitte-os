export type Engineer = { id: string; name: string }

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
}

export type Command =
  | { prompt: string; baseCommit: string }
  | { action: 'approve' | 'stop' }
  | { action: 'share' | 'revoke'; reviewerId: string; candidateCommit: string }
  | { action: 'comment'; text: string; candidateCommit: string }

export const isSessionId = (id: string) => typeof id === 'string' && /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(id)
export const isActive = ({ status }: Session) => ['queued', 'running', 'stopping'].includes(status)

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
