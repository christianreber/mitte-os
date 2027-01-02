import { StyleSheet, Text } from 'react-native'

import { useSelection } from '@/data/workspace'
import { geist, useMorning } from '@/theme/morning'
import { colors } from '@/theme/tokens'

/** Staging writes to the shared database. Nobody should mistake it for a sandbox. */
export function StagingMark() {
  const { phone } = useMorning()
  const staging = useSelection(state => state.profile.testbetrieb)
  if (!staging) return null
  return (
    <Text accessibilityLabel="Staging · Echte Daten" numberOfLines={1} style={styles.mark}>
      {phone ? 'Staging' : 'Staging · Echte Daten'}
    </Text>
  )
}

const styles = StyleSheet.create({
  mark: {
    ...geist(), fontSize: 11, lineHeight: 18, flexShrink: 0, paddingHorizontal: 6, borderRadius: 5,
    color: colors.warning, backgroundColor: colors.warningSoft
  }
})
