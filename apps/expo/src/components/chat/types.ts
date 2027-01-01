import type { ReactNode } from 'react'

import type { ChatRow, Delivery } from '@/domain/chat'
import type { Message } from '@/domain/types'

export type ChatMessage = ChatRow & {
  own: boolean
  delivery?: Delivery
  error?: string
  reactions: [string, number[]][]
  quoted?: Message
}
export type ChatFeatures = { replies: boolean; reactions: boolean }
export type ChatHandlers = {
  onReply: (message: Message) => void
  onReact: (message: Message, emoji: string, active: boolean) => void
  onRetry: (message: Message) => void
  onDiscard: (message: Message) => void
  onCopy: (message: Message) => void
}
export type MessageListProps = ChatHandlers & {
  rows: ChatMessage[]
  group: boolean
  features: ChatFeatures
  typing: string
  account: number
}

export type ChatFrameProps = {
  title: string
  members: string[]
  subtitle?: string
  onBack: () => void
  list: ReactNode
  composer: ReactNode
}
