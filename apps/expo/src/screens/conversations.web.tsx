import { StyleSheet, View, useWindowDimensions } from 'react-native'

import { ConversationList, splitMessagesAt } from '@/components/chat/conversation-list'
import { Empty } from '@/components/list'

export function ConversationsScreen() {
  const { width } = useWindowDimensions()
  if (width < splitMessagesAt) return <ConversationList />
  return <View style={styles.empty}><Empty icon="messages" text="Wähle ein Gespräch aus oder beginne ein neues." /></View>
}
const styles = StyleSheet.create({ empty: { flex: 1, justifyContent: 'center' } })
