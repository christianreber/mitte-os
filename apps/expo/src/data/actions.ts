import { randomUUID } from 'expo-crypto'

import { addReply, isClosed, newDiscussion, voteOn } from '@/domain/discussions'
import type { Choice } from '@/domain/discussions'
import type { Conversation } from '@/domain/conversations'
import { newTask, withComment, withStatus } from '@/domain/tasks'
import type { Message, TaskStatus } from '@/domain/types'

import { request } from './http'
import { getWorkspace, revisionOf, save, savePersonal, synchronize } from './workspace'
import type { Upload } from './workspace'

function ready() {
  const workspace = getWorkspace()
  if (workspace.phase !== 'ready') throw new Error('Not signed in.')
  return workspace
}

export function sendMessage(to: string[], group: boolean, content: string, images: Upload[], replyTo?: string) {
  const { profile } = ready()
  const message: Message = {
    id: randomUUID(), an: group ? to : to[0]!, von: profile.name, zeit: Date.now(), inhalt: content, gelesen: [],
    ...(replyTo && { antwortAuf: replyTo })
  }
  return save('nachrichten', message.id, () => message, { images, keepFailed: true })
}

export async function markConversationRead(room: Conversation) {
  const { profile } = ready()
  if (!room.unread.length) return
  if (room.groupStart) {
    await savePersonal({ art: 'gruppe', start: room.groupStart, anzahl: room.received })
    return
  }
  await Promise.all(room.unread.map(message => save('nachrichten', message.id, current => {
    if (!current) return null
    return current.gelesen.includes(profile.name) ? current : { ...current, gelesen: [...current.gelesen, profile.name] }
  })))
}

export const vote = (id: string, number: number, choice: Choice) => {
  const { profile } = ready()
  return save('fragen', id, current => (current ? voteOn(current, number, profile.name, choice) : null))
}

export const reply = (id: string, content: string, images: Upload[], replyTo?: number) => {
  const { profile } = ready()
  const time = Date.now()
  return save('fragen', id, current =>
    (current ? addReply(current, { person: profile.name, inhalt: content, zeit: time, antwortAuf: replyTo }) : null), { images })
}

export const setClosed = (id: string, closed: boolean) => {
  const { profile } = ready()
  return save('fragen', id, current => {
    if (!current) return null
    if (isClosed(current) === closed) return current
    return { ...current, verlauf: [...current.verlauf, { person: profile.name, zeit: Date.now(), abgeschlossen: closed }] }
  })
}

export async function createDiscussion(fields: { titel: string; grund: string; projekt: string }) {
  const { profile } = ready()
  const id = randomUUID()
  const discussion = newDiscussion({ id, ...fields, person: profile.name, zeit: Date.now() })
  return { id, result: await save('fragen', id, () => discussion) }
}

export async function createTask(fields: { titel: string; inhalt: string; projekt: string; person: string }) {
  const { profile, data } = ready()
  const id = randomUUID()
  const nummer = Math.max(0, ...data.aufgaben.map(task => task.nummer)) + 1
  const task = newTask({ id, nummer, ...fields, erstelltVon: profile.name })
  return { id, result: await save('aufgaben', id, () => task) }
}

export const setTaskStatus = (id: string, status: TaskStatus) => {
  const { profile } = ready()
  return save('aufgaben', id, current => {
    if (!current) return null
    if (current.status === status) return current
    // Work in progress always needs a responsible person.
    return withStatus(status === 'arbeit' && !current.person ? { ...current, person: profile.name } : current, status)
  })
}

export const commentTask = (id: string, content: string, images: Upload[]) => {
  const { profile } = ready()
  const comment = { person: profile.name, inhalt: content, zeit: Date.now() }
  return save('aufgaben', id, current => (current ? withComment(current, comment) : null), { images })
}

/** The first report hides the message for everyone until the administration has decided. */
export async function reportMessage(id: string, reason: string): Promise<{ ok: true; hidden: boolean } | { ok: false; message: string }> {
  const { profile } = ready()
  try {
    const response = await request('/api/meldungen', {
      method: 'PUT', account: profile.id,
      json: {
        aktion: 'melden', bereich: 'nachrichten', eintrag: id, nr: 0, fassung: revisionOf('nachrichten', id),
        grund: reason.trim(), bestaetigt: true, privat: true
      }
    })
    if (!response.ok) return { ok: false, message: reportErrors[response.status] ?? 'Bitte prüfe deine Angaben und versuche es erneut.' }
    const { verdeckt: hidden } = await response.json() as { verdeckt: boolean }
    void synchronize(true)
    return { ok: true, hidden }
  } catch {
    return { ok: false, message: 'Verbindung fehlgeschlagen. Prüfe unter „Meldungen“, ob der Vorgang angekommen ist.' }
  }
}
const reportErrors: Record<number, string> = {
  403: 'Du kannst diesen Fall nicht selbst prüfen oder melden.',
  409: 'Die Stelle hat sich geändert oder wurde schon gemeldet. Bitte prüfe den aktuellen Stand.',
  429: 'Zu viele Meldungen in kurzer Zeit. Bei dringenden Fällen schreib an christian@mitte.de.',
  503: 'Meldungen sind gerade nicht verfügbar. Bitte versuche es erneut oder schreib an christian@mitte.de.'
}
