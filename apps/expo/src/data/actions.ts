import { randomUUID } from 'expo-crypto'

import { voteOn } from '@/domain/discussions'
import type { Choice } from '@/domain/discussions'
import type { Conversation } from '@/domain/conversations'
import { withStatus } from '@/domain/tasks'
import type { Message, Poll, TaskStatus } from '@/domain/types'

import { getWorkspace, save, savePersonal } from './workspace'
import type { Upload } from './workspace'

function ready() {
  const workspace = getWorkspace()
  if (workspace.phase !== 'ready') throw new Error('Not signed in.')
  return workspace
}

export function sendMessage(to: string[], group: boolean, content: string, images: Upload[], replyTo?: string, poll?: Poll) {
  const { profile } = ready()
  const message: Message = {
    id: randomUUID(), an: group ? to : to[0]!, von: profile.name, zeit: Date.now(), inhalt: content, gelesen: [],
    ...(replyTo && { antwortAuf: replyTo }), ...(poll && { umfrage: poll })
  }
  return save('nachrichten', message.id, current => current ?? message, { images, keepFailed: true })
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

export const setTaskStatus = (id: string, status: TaskStatus) => {
  const { profile } = ready()
  return save('aufgaben', id, current => {
    if (!current) return null
    if (current.status === status) return current
    // Work in progress always needs a responsible person.
    return withStatus(status === 'arbeit' && !current.person ? { ...current, person: profile.name } : current, status)
  })
}
