import { dayKey } from './time.ts'
import type { Message } from './types.ts'

/** Same selection as the web chat, the server rejects anything else. */
export const reactionNames: Record<string, string> = {
  '👍': 'Daumen hoch', '❤️': 'Herz', '😂': 'Lachen', '😮': 'Überrascht', '😢': 'Traurig', '🙏': 'Danke'
}
export const reactionEmojis = Object.keys(reactionNames)

const groupPause = 10 * 60 * 1000
const previewLength = 500
const previewLines = 12

export type ChatRow = { message: Message; newDay: boolean; firstUnread: boolean; first: boolean; last: boolean }

/** Consecutive messages of one person form a group until a new day, a pause or a call. */
export function groupMessages(messages: Message[], unreadFrom?: string): ChatRow[] {
  const rows = messages.map((message, index) => {
    const before = messages[index - 1]
    const newDay = !before || dayKey(before.zeit) !== dayKey(message.zeit)
    const firstUnread = !!unreadFrom && message.id === unreadFrom
    const first = newDay || firstUnread || before.von !== message.von || !!message.anruf || !!before.anruf ||
      message.zeit - before.zeit > groupPause
    return { message, newDay, firstUnread, first, last: true }
  })
  rows.forEach((row, index) => { row.last = rows[index + 1]?.first ?? true })
  return rows
}

export const isLong = (content: string) => content.length > previewLength || content.split('\n').length > previewLines

export function shorten(content: string): string {
  const lines = content.split('\n').slice(0, previewLines).join('\n')
  return lines.length > previewLength ? `${lines.slice(0, previewLength).trimEnd()} …` : `${lines} …`
}

export type Delivery = 'sending' | 'sent' | 'read' | 'failed'
export const deliveryNames: Record<Delivery, string> = {
  sending: 'Wird gesendet', sent: 'Gesendet', read: 'Gelesen', failed: 'Nicht gesendet'
}

/** Groups store no read receipts for the sender, so only direct messages can become read. */
export function deliveryOf(message: Message, pending?: 'sending' | 'confirmed' | 'failed'): Delivery {
  if (pending === 'sending') return 'sending'
  if (pending === 'failed') return 'failed'
  return !Array.isArray(message.an) && message.gelesen.includes(message.an) ? 'read' : 'sent'
}

export function typingText(names: string[]): string {
  if (!names.length) return ''
  if (names.length === 1) return `${names[0]} schreibt …`
  if (names.length === 2) return `${names[0]} und ${names[1]} schreiben …`
  return `${names.length} Personen schreiben …`
}

export type ChatLive = {
  stand: string
  /** Changes with every new or edited message and every read receipt. */
  verlauf: string
  reaktionen: Record<string, [string, number[]][]>
  schreiben: number[]
}

export function toggleReaction(
  current: [string, number[]][] | undefined, emoji: string, account: number, active: boolean
): [string, number[]][] {
  const list = (current ?? []).map(([sign, accounts]) =>
    [sign, sign === emoji ? accounts.filter(id => id !== account) : accounts] as [string, number[]])
  if (active) {
    const entry = list.find(([sign]) => sign === emoji)
    if (entry) entry[1].push(account)
    else list.push([emoji, [account]])
  }
  return list.filter(([, accounts]) => accounts.length)
}
