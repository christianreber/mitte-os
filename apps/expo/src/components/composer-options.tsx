import { MenuView } from '@expo/ui/community/menu'
import { StyleSheet, View } from 'react-native'

import { colors, useDensity } from '@/theme/tokens'

import type { ComposerOption } from './composer-menu'
import { icons } from './icon-names'
import { MorningIcon } from './morning-icon'

export function ComposerOptions({ options, disabled }: { options: ComposerOption[]; disabled?: boolean }) {
  const { iconButton } = useDensity()
  const trigger = <View accessible accessibilityRole="button" accessibilityLabel="Hinzufügen"
    accessibilityState={{ disabled }} style={[iconButton, styles.center, disabled && styles.disabled]}>
    <View style={styles.circle}><MorningIcon name="add" size={22} /></View>
  </View>
  if (disabled) return trigger
  return <MenuView style={iconButton} actions={options.map(({ label, icon }) => ({ title: label, image: icons[icon === 'history' ? 'clock' : icon].ios }))}
    onPressAction={({ nativeEvent }) => options.find(option => option.label === nativeEvent.event)?.run()}>
    {trigger}
  </MenuView>
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  circle: { backgroundColor: colors.muted, borderRadius: 16, padding: 5 },
  disabled: { opacity: 0.45 }
})
