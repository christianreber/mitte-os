import type { ChatRow, Delivery, Reactions } from '@/domain/chat'
import type { Message } from '@/domain/types'

export type ChatMessage = ChatRow & {
  own: boolean
  /** Reported and hidden for everyone until the administration has decided. */
  hidden: boolean
  delivery?: Delivery
  error?: string
  reactions: Reactions
  /** `null` means that the original no longer exists. */
  quoted?: { message: Message; hidden: boolean } | null
}
export type ChatFeatures = { replies: boolean; reactions: boolean; reports: boolean }
export type ChatHandlers = {
  onReply: (message: Message) => void
  onReact: (message: Message, emoji: string, active: boolean) => void
  onRetry: (message: Message) => void
  onDiscard: (message: Message) => void
  onCopy: (message: Message) => void
}
export type MessageListProps = ChatHandlers & {
  rows: ChatMessage[]
  /** Name of the group or the other person. */
  name: string
  group: boolean
  features: ChatFeatures
  typing: string[]
  account: number
}
/** Reactions and replies need a message that the server already knows. */
export const isStored = (row: ChatMessage) => row.delivery !== 'sending' && row.delivery !== 'failed'
export const canReport = (row: ChatMessage, features: ChatFeatures) => features.reports && !row.own && !row.hidden
