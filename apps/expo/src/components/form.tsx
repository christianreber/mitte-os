import { StyleSheet, TextInput, View } from 'react-native'
import type { TextInputProps } from 'react-native'

import { colors, isWeb, radius, spacing, type } from '@/theme/tokens'

import { noteActivity } from '@/data/polling'
import { T } from './text'

export function Field({ label, multiline, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={styles.field}>
      <T variant="label">{label}</T>
      <TextInput
        onChange={noteActivity}
        testID={label} aria-label={label} multiline={multiline} placeholderTextColor={colors.textMuted} selectionColor={colors.accent} {...props}
        style={[styles.input, multiline && styles.multiline]}
      />
    </View>
  )
}
const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  input: {
    ...type.body, lineHeight: undefined, color: colors.text, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line,
    borderRadius: radius.md, paddingHorizontal: spacing.md, minHeight: isWeb ? 38 : 48
  },
  multiline: { minHeight: 140, paddingTop: spacing.md, paddingBottom: spacing.md, textAlignVertical: 'top' }
})
