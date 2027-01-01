import { Slot, usePathname } from 'expo-router'
import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'

import { useMorning } from '@/theme/morning'

import { ConversationList } from './chat/conversation-list'
import { NavigationLayout } from './navigation-layout'

export function AppNavigator() {
  const path = usePathname()
  const { split } = useMorning()
  const index = path === '/messages'
  useEffect(() => {
    if (path === '/home') document.title = 'Start · MITTE OS'
  }, [path])
  return (
    <NavigationLayout>
      <View style={styles.shell}>
        {(index || path.startsWith('/messages/')) && <ConversationList split={split} hidden={!split && !index} />}
        <View style={[styles.main, index && !split && styles.hidden]}><Slot /></View>
      </View>
    </NavigationLayout>
  )
}

const styles = StyleSheet.create({
  shell: { flex: 1, flexDirection: 'row' },
  hidden: { display: 'none' },
  main: { flex: 1, minWidth: 0, minHeight: 0 }
})
