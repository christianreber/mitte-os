import { createContext, useContext } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useSelection } from '@/data/workspace'
import { geist, morning, useMorning } from '@/theme/morning'
import { colors, desktopLayout, isWeb } from '@/theme/tokens'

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
      <View style={phone && !compact && styles.circle}>
        <MorningIcon name={phone ? 'menu' : 'sidebar'} size={compact ? desktopLayout.navIcon : phone ? 18 : 16} />
      </View>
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
      <StagingMark short={phone} />
      <HomeActions />
    </View>
  )
}

// Staging writes to the shared database. Nobody should mistake it for a sandbox.
function StagingMark({ short }: { short: boolean }) {
  const staging = useSelection(state => state.profile.testbetrieb)
  if (!staging) return null
  return <Text accessibilityLabel="Staging · Echte Daten" style={styles.staging}>{short ? 'Staging' : 'Staging · Echte Daten'}</Text>
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  compact: { gap: 4, paddingHorizontal: 8 },
  staging: { ...geist(), fontSize: 11, lineHeight: 18, color: colors.warning, backgroundColor: colors.warningSoft, borderRadius: 5, paddingHorizontal: 6 },
  bar: { flexDirection: 'row', alignItems: 'center', backgroundColor: morning.background, gap: 8, paddingHorizontal: 14, zIndex: 1 },
  button: { alignItems: 'center', justifyContent: 'center' },
  circle: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: morning.card, borderColor: morning.line, borderWidth: 0.8 }
})
