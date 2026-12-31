import { StyleSheet, View } from 'react-native'

import { colors } from '@/theme/tokens'

import { T } from './text'

/** Bots carry the same mark everywhere, so nobody has to recognize them by color or picture. */
export function BotBadge() {
  return <View testID="bot-badge" style={styles.badge}><T variant="small" color={colors.accent} accessibilityLabel="Automatisches Konto" style={styles.text}>Bot</T></View>
}
const styles = StyleSheet.create({
  badge: { alignSelf: 'center', paddingHorizontal: 6, borderRadius: 5, backgroundColor: colors.accentSoft },
  text: { fontSize: 11, lineHeight: 17, fontWeight: '600' }
})
