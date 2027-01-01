import { Slot, usePathname } from 'expo-router'
import { useEffect } from 'react'
import { StyleSheet, View, useWindowDimensions } from 'react-native'

import { ConversationList, splitMessagesAt } from './chat/conversation-list'
import { NavigationLayout } from './navigation-layout'

export function AppNavigator() {
  const path = usePathname()
  const { width } = useWindowDimensions()
  useEffect(() => {
    if (path === '/home') document.title = 'Start · MITTE OS'
  }, [path])
  return (
    <NavigationLayout>
      <View style={styles.shell}>
        {width >= splitMessagesAt && (path === '/messages' || path.startsWith('/messages/')) && <ConversationList split />}
        <View style={styles.main}><Slot /></View>
      </View>
    </NavigationLayout>
  )
}

const styles = StyleSheet.create({
  shell: { flex: 1, flexDirection: 'row' },
  main: { flex: 1, minWidth: 0, minHeight: 0 }
})
