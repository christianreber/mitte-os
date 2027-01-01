import { router, Slot, usePathname } from 'expo-router'
import { useEffect } from 'react'
import { StyleSheet, View, useWindowDimensions } from 'react-native'

import { ConversationList, splitMessagesAt } from './chat/conversation-list'
import { NavigationLayout } from './navigation-layout'

export function AppNavigator() {
  const path = usePathname()
  const { width } = useWindowDimensions()
  useEffect(() => {
    if (path === '/home') document.title = 'Start · MITTE OS'
    function keyboard(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !event.shiftKey && !event.altKey) {
        event.preventDefault()
        if (path !== '/search') router.push('/search')
      }
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  }, [path])
  return (
    <NavigationLayout>
      <View style={styles.shell}>
        {width >= splitMessagesAt && (path === '/messages' || path.startsWith('/messages/')) && <ConversationList />}
        <View style={styles.main}><Slot /></View>
      </View>
    </NavigationLayout>
  )
}

const styles = StyleSheet.create({
  shell: { flex: 1, flexDirection: 'row' },
  main: { flex: 1, minWidth: 0, minHeight: 0 }
})
