import { useLocalSearchParams } from 'expo-router'

import { ConversationScreen } from '@/screens/conversation'

export default function Conversation() {
  const { conversation } = useLocalSearchParams<{ conversation: string }>()
  return <ConversationScreen key={conversation} slug={conversation} />
}
