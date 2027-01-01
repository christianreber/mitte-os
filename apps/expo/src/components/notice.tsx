import { useEffect, useSyncExternalStore } from 'react'
import { StyleSheet, View } from 'react-native'

import { colors, radius, spacing } from '@/theme/tokens'

import { errorFeedback } from './haptics'
import { T } from './text'

let message = ''
const listeners = new Set<() => void>()
function set(next: string) {
  message = next
  for (const listener of listeners) listener()
}
export function showError(text: string) {
  errorFeedback()
  set(text)
}
export const showNotice = set
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function NoticeHost() {
  const text = useSyncExternalStore(subscribe, () => message, () => message)
  useEffect(() => {
    if (!text) return
    const timer = setTimeout(() => set(''), 6000)
    return () => clearTimeout(timer)
  }, [text])
  return (
    <View role="status" aria-live="polite" pointerEvents="none" style={styles.host}>
      {!!text && <View style={styles.notice}><T variant="small" color={colors.onAccent}>{text}</T></View>}
    </View>
  )
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: 0, right: 0, bottom: 110, alignItems: 'center', paddingHorizontal: spacing.lg },
  notice: { backgroundColor: colors.text, borderRadius: radius.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, maxWidth: 480 }
})
