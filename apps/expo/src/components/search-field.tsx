import { StyleSheet, TextInput, View } from 'react-native'

import { noteActivity } from '@/data/polling'
import { geist, useMorning } from '@/theme/morning'
import { colors, desktop, radius, spacing } from '@/theme/tokens'

import { MorningIcon } from './morning-icon'

type Props = { label: string; placeholder?: string; value: string; onChange: (value: string) => void }

/** Filters the list below it. The label is only read aloud. */
export function SearchField({ label, placeholder = label, value, onChange }: Props) {
  const { compact, phone, target, type } = useMorning()
  return (
    <View style={[styles.search, phone && styles.full, compact && desktop.field]}>
      <MorningIcon name="search" size={15} color={colors.textMuted} />
      <TextInput testID={label} aria-label={label} placeholder={placeholder} placeholderTextColor={colors.textMuted}
        autoCorrect={false} value={value} onChange={noteActivity} onChangeText={onChange}
        style={[styles.input, compact ? [styles.compact, { fontSize: type.body }] : { minHeight: target }]} />
    </View>
  )
}

const styles = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, backgroundColor: colors.card,
    borderRadius: radius.full, borderWidth: 1, borderColor: colors.line, gap: spacing.sm, width: 280, maxWidth: '100%' },
  full: { width: '100%' },
  compact: { paddingVertical: spacing.xs },
  // Safari on iOS zooms into inputs with smaller text.
  input: { ...geist(), fontSize: 16, color: colors.text, flex: 1, minWidth: 0, paddingVertical: spacing.sm }
})
