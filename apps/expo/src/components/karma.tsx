import { StyleSheet, View } from 'react-native'

import { scoreText } from '@/domain/discussions'
import { colors } from '@/theme/tokens'

import { Icon } from './icon'
import { T } from './text'

/** The same arrow as on the votes that make up most of the karma. `named` adds the word where no label stands next to it. */
export function Karma({ points, named }: { points: number; named?: boolean }) {
  return (
    <View testID="karma" accessible role="img" aria-label={`${scoreText(points)} Karma`} style={styles.karma}>
      <Icon name="up" size={15} color={colors.textMuted} />
      <T variant="small" style={styles.points}>{scoreText(points)}</T>
      {named && <T variant="small" muted>Karma</T>}
    </View>
  )
}
const styles = StyleSheet.create({
  karma: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  points: { fontVariant: ['tabular-nums'] }
})
