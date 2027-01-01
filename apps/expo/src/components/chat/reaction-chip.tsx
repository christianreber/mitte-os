import { Pressable, StyleSheet } from 'react-native'

import { T } from '@/components/text'
import { reactionNames } from '@/domain/chat'
import { colors, radius } from '@/theme/tokens'

export type ReactionChipProps = { emoji: string; names: string[]; active: boolean; onPress: () => void; onNames: () => void }

/** A long press shows who reacted. */
export function ReactionChip({ emoji, names, active, onPress, onNames }: ReactionChipProps) {
  return (
    <Pressable
      accessibilityRole="button" accessibilityState={{ selected: active }} hitSlop={6}
      accessibilityLabel={`${reactionNames[emoji] ?? emoji}: ${names.join(', ')}`}
      onPress={onPress} onLongPress={onNames} style={[styles.chip, active && styles.active]}
    >
      <T variant="small">{emoji}{names.length > 1 ? ` ${names.length}` : ''}</T>
    </Pressable>
  )
}
const styles = StyleSheet.create({
  chip: { paddingHorizontal: 7, paddingVertical: 1, borderRadius: radius.full, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  active: { borderColor: colors.accent, backgroundColor: colors.accentSoft }
})
