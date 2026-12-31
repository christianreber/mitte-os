import { joinNames } from './conversations.ts'
import { clock, dayKey } from './time.ts'
import type { Message } from './types.ts'

/** The service reads this list as well and rejects anything else. */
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

export type ConnectionState = 'connected' | 'interrupted' | 'denied'
export type ChatNotice = { text: string; action?: string; locked?: boolean }

/** The most important reason why the conversation is not up to date or cannot be continued. */
export function chatNotice({ online, connection, inactive }: { online: boolean; connection: ConnectionState; inactive: string[] }): ChatNotice | null {
  if (!online) return { text: 'Du bist offline. Dein Entwurf bleibt erhalten.' }
  if (connection === 'denied') return { text: 'Du hast keinen Zugriff mehr auf dieses Gespräch.', action: 'Erneut prüfen', locked: true }
  if (connection === 'interrupted') return { text: 'Verbindung unterbrochen. Wird wiederhergestellt …', action: 'Jetzt versuchen' }
  if (!inactive.length) return null
  return {
    text: `${joinNames(inactive)} ${inactive.length === 1 ? 'ist' : 'sind'} nicht mehr aktiv. Beginne für weitere Nachrichten ein neues Gespräch.`,
    locked: true
  }
}

/** Messages from others that arrived below the last one the reader has seen. */
export function countNew(rows: { message: Message; own: boolean }[], lastSeen: string | null): number {
  const index = rows.findIndex(row => row.message.id === lastSeen)
  return index < 0 ? 0 : rows.slice(index + 1).filter(row => !row.own).length
}

export const endLabel = (fresh: number) =>
  !fresh ? 'Zum Ende' : fresh === 1 ? '1 neue Nachricht' : `${fresh} neue Nachrichten`

type FactsInput = {
  message: Message; me: string; delivery?: Delivery; reactions: Reactions; nameOf: (account: number) => string
}
/** Label and value of every line in the details of a message. */
export function messageFacts({ message, me, delivery, reactions, nameOf }: FactsInput): [string, string][] {
  const day = new Date(message.zeit).toLocaleDateString('de-DE', { dateStyle: 'full' })
  const facts: [string, string][] = [
    ['Von', message.von === me ? 'Dir' : message.bot ? `${message.von} (Bot)` : message.von],
    ['An', joinNames([message.an].flat().map(name => (name === me ? 'dich' : name)))],
    ['Gesendet', `${day} um ${clock(message.zeit)} Uhr`]
  ]
  if (delivery) {
    const unread = delivery === 'sent' && !Array.isArray(message.an)
    facts.push(['Status', unread ? 'Gesendet, noch nicht gelesen' : deliveryNames[delivery]])
  }
  if (reactions.length) facts.push(['Reaktionen', reactions.map(([emoji, accounts]) => `${emoji} ${joinNames(accounts.map(nameOf))}`).join('\n')])
  return facts
}

export type Reactions = [string, number[]][]
export type ChatLive = {
  stand: string
  /** Changes with every new message and read receipt. */
  verlauf: string
  reaktionen: Record<string, Reactions>
  schreiben: number[]
}

/** Sets the wanted state, so repeating the call changes nothing. */
export function toggleReaction(current: Reactions | undefined, emoji: string, account: number, active: boolean): Reactions {
  const list = (current ?? []).map(([sign, accounts]) =>
    [sign, sign === emoji && !(active && accounts.includes(account)) ? accounts.filter(id => id !== account) : accounts] as [string, number[]])
  if (active) {
    const entry = list.find(([sign]) => sign === emoji)
    if (entry && !entry[1].includes(account)) entry[1].push(account)
    else if (entry) return list
    else list.push([emoji, [account]])
  }
  return list.filter(([, accounts]) => accounts.length)
}
