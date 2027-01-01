import { StyleSheet, View, useWindowDimensions } from 'react-native'

import { ConversationList, splitMessagesAt } from '@/components/chat/conversation-list'
import { HomeActions } from '@/components/home-actions'
import { Empty } from '@/components/list'

export function ConversationsScreen() {
  const { width } = useWindowDimensions()
  if (width < splitMessagesAt) return <ConversationList />
  return (
    <>
      <View style={styles.head}><HomeActions /></View>
      <View style={styles.empty}><Empty icon="messages" text="Wähle ein Gespräch aus oder beginne ein neues." /></View>
    </>
  )
}
const styles = StyleSheet.create({
  head: { alignItems: 'flex-end', paddingVertical: 8, paddingHorizontal: 16 },
  empty: { flex: 1, justifyContent: 'center' }
})
