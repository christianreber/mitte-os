import { Slot, usePathname } from 'expo-router'
import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { useMorning } from '@/theme/morning'

import { ConversationList } from './chat/conversation-list'
import { NavigationLayout } from './navigation-layout'
import { ListPlaces, type ListPlace } from './page.web'

export function AppNavigator() {
  const path = usePathname()
  const [places] = useState(() => new Map<string, ListPlace>())
  const { split } = useMorning()
  const index = path === '/messages'
  useEffect(() => {
    const title = { '/home': 'Start', '/messages': 'Nachrichten' }[path]
    if (title) document.title = title + ' · MITTE OS'
  }, [path])
  return (
    <NavigationLayout>
      <View style={styles.shell}>
        {(index || path.startsWith('/messages/')) && <ConversationList split={split} hidden={!split && !index} />}
        <View style={[styles.main, index && !split && styles.hidden]}>
          <ListPlaces.Provider value={places}><Slot /></ListPlaces.Provider>
        </View>
      </View>
    </NavigationLayout>
  )
}

const styles = StyleSheet.create({
  shell: { flex: 1, flexDirection: 'row' },
  hidden: { display: 'none' },
  main: { flex: 1, minWidth: 0, minHeight: 0 }
})
