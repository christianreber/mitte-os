import { StyleSheet, View } from 'react-native'

import { Button } from '@/components/button'
import { T } from '@/components/text'
import type { ChatNotice } from '@/domain/chat'
import { colors, radius, spacing } from '@/theme/tokens'

/** Explains above the composer why the conversation is not up to date or cannot be continued. */
export function ChatStatus({ notice, onAction }: { notice: ChatNotice | null; onAction: () => void }) {
  return (
    <View role="status" aria-live="polite">
      {notice && (
        <View style={styles.line}>
          <T variant="small" style={styles.text}>{notice.text}</T>
          {notice.action && <Button variant="plain" label={notice.action} onPress={onAction} />}
        </View>
      )}
    </View>
  )
}
const styles = StyleSheet.create({
  line: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm, minHeight: 36,
    paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.muted
  },
  text: { flex: 1, minWidth: 0, paddingVertical: spacing.xs }
})
