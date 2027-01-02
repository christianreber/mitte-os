import { StyleSheet, TextInput } from 'react-native'

import { noteActivity } from '@/data/polling'
import { georgia, morning, useMorning } from '@/theme/morning'
import { spacing } from '@/theme/tokens'

export { WritingField as DiscussionBody } from './writing-field'

type Input = { label: string; value: string; disabled: boolean; change: (text: string) => void }

export function DiscussionTitle({ label, value, disabled, change }: Input) {
  const { type } = useMorning()
  return (
    <TextInput testID={label} aria-label={label} placeholder={label} placeholderTextColor={morning.muted} maxLength={160}
      selectionColor={morning.accent} onChange={noteActivity} editable={!disabled} value={value} onChangeText={change}
      style={[styles.title, { fontSize: type.title - 5 }]} />
  )
}

const styles = StyleSheet.create({
  title: { ...georgia(), minHeight: 44, color: morning.text, paddingVertical: spacing.xs, paddingHorizontal: 0, letterSpacing: -0.5 },
})
