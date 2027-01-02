import { createContext, useContext } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { morning, useMorning } from '@/theme/morning'
import { desktopLayout, isWeb } from '@/theme/tokens'

import { Breadcrumb } from './breadcrumb'
import { HomeActions } from './home-actions'
import { MorningIcon, Wordmark } from './morning-icon'

export const OpenMenu = createContext<(() => void) | null>(null)

export function MenuButton() {
  const { phone, compact, target } = useMorning()
  const open = useContext(OpenMenu)
  if (!open) return null
  return (
    <Pressable nativeID="workspace-menu" onPress={open} accessibilityRole="button" accessibilityLabel={phone ? 'Menü öffnen' : 'Seitenleiste einblenden'}
      style={[styles.button, { width: target, height: target }]}>
      <MorningIcon name={phone ? 'menu' : 'sidebar'} color={morning.muted} size={compact ? desktopLayout.navIcon : phone ? 19 : 17} />
    </Pressable>
  )
}

export function WorkspaceHeader({ title }: { title?: string }) {
  const { phone, header, split } = useMorning()
  const { top } = useSafeAreaInsets()
  return (
    <View style={[styles.bar, phone && styles.compact, { paddingTop: top, minHeight: top + header }]}>
      <MenuButton />
      <View style={styles.fill}>
        {isWeb ? <Breadcrumb title={title} /> : !split && <Wordmark width={70} />}
      </View>
      <HomeActions />
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  compact: { gap: 4, paddingHorizontal: 8 },
  bar: { flexDirection: 'row', alignItems: 'center', backgroundColor: morning.background, gap: 8, paddingHorizontal: 14, zIndex: 1 },
  button: { alignItems: 'center', justifyContent: 'center' }
})
