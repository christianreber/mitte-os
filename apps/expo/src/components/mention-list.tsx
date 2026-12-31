import { Pressable, StyleSheet, View } from 'react-native'

import type { Mention } from '@/domain/mentions'
import { colors, radius, spacing, touchTarget } from '@/theme/tokens'

import { Avatar } from './avatar'
import { BotBadge } from './bot-badge'
import { T } from './text'

export const mentionOptionId = (account: number) => `mention-${account}`

/** The types of React Native do not know this role, the web needs it for the options. */
const listbox = { role: 'listbox' } as object

type Props = { members: Mention[]; active: number; onPick: (member: Mention) => void }
/** The focus stays in the text field, which names the highlighted option for screen readers. */
export function MentionList({ members, active, onPick }: Props) {
  return (
    <View nativeID="mention-list" {...listbox} aria-label="Person erwähnen" style={styles.list}>
      {members.map((member, index) => (
        <Pressable
          key={member.account} nativeID={mentionOptionId(member.account)} testID={mentionOptionId(member.account)} role="option" aria-selected={index === active} tabIndex={-1}
          onPress={() => onPick(member)}
          style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [styles.option, (index === active || hovered || pressed) && styles.active]}
        >
          <Avatar name={member.name} size={24} />
          <T numberOfLines={1}>{member.name}</T>
          {member.bot && <BotBadge />}
        </Pressable>
      ))}
    </View>
  )
}
const styles = StyleSheet.create({
  list: { padding: spacing.xs, marginBottom: spacing.xs, borderBottomWidth: 1, borderBottomColor: colors.line },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: touchTarget + 4, paddingHorizontal: spacing.sm, borderRadius: radius.sm },
  active: { backgroundColor: colors.muted }
})
