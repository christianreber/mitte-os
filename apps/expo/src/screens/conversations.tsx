import { router } from 'expo-router'

import { ConversationList } from '@/components/chat/conversation-list'
import { PageHeader } from '@/components/page'

export function ConversationsScreen() {
  return (
    <>
      <PageHeader title="Nachrichten" actions={[{ label: 'Neue Nachricht', icon: 'add', onPress: () => router.push('/messages/new') }]} />
      <ConversationList />
    </>
  )
}
