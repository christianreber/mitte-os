import { StyleSheet, TextInput, View } from 'react-native'
import type { TextInputProps } from 'react-native'

import { colors, radius, spacing, useDensity } from '@/theme/tokens'

import { noteActivity } from '@/data/polling'
import { T } from './text'

export function Field({ label, multiline, ...props }: TextInputProps & { label: string }) {
  const { field, type } = useDensity()
  return (
    <View style={styles.field}>
      <T variant="label">{label}</T>
      <TextInput
        onChange={noteActivity}
        testID={label} aria-label={label} multiline={multiline} placeholderTextColor={colors.textMuted} selectionColor={colors.accent} {...props}
        style={[type.body, field, styles.input, multiline && styles.multiline]}
      />
    </View>
  )
}
const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  input: {
    lineHeight: undefined, color: colors.text, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line,
    borderRadius: radius.md, paddingHorizontal: spacing.md
  },
  multiline: { minHeight: 140, paddingTop: spacing.md, paddingBottom: spacing.md, textAlignVertical: 'top' }
})
