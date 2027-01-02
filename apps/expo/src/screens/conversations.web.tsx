import { StyleSheet, View } from 'react-native'

import { HomeActions } from '@/components/home-actions'
import { useMorning } from '@/theme/morning'

export function ConversationsScreen() {
  const { split, compact, header } = useMorning()
  if (!split) return null
  return (
    <View style={[styles.head, compact ? { minHeight: header } : styles.touch]}><HomeActions /></View>
  )
}
const styles = StyleSheet.create({
  head: { alignItems: 'flex-end', justifyContent: 'center', paddingHorizontal: 16 },
  touch: { paddingVertical: 8 }
})
