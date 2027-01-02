import { BottomSheet, RNHostView } from '@expo/ui'
import { Pressable, StyleSheet, View } from 'react-native'

import { tapFeedback } from '@/components/haptics'
import { ReportButton } from '@/components/report-button'
import { Row } from '@/components/list'
import { Icon } from '@/components/icon'
import { T } from '@/components/text'
import { reactionEmojis, reactionNames } from '@/domain/chat'
import { colors, spacing } from '@/theme/tokens'

import type { ChatFeatures, ChatHandlers, ChatMessage } from './types'

type Props = ChatHandlers & { row: ChatMessage | null; features: ChatFeatures; account: number; onClose: () => void }

/** The sheet of the operating system: SwiftUI on iOS and Material 3 on Android. */
export function MessageSheet({ row, features, account, onClose, onReply, onReact, onCopy }: Props) {
  // Reactions and replies need a message that the server already knows.
  const stored = !!row && row.delivery !== 'sending' && row.delivery !== 'failed'
  const run = (action: () => void) => () => { tapFeedback(); onClose(); action() }
  return (
    <BottomSheet isPresented={!!row} onDismiss={onClose}>
      <RNHostView matchContents>
        <View style={styles.sheet}>
          {row && stored && features.reactions && (
            <View style={styles.reactions}>
              {reactionEmojis.map(emoji => {
                const active = !!row.reactions.find(([sign]) => sign === emoji)?.[1].includes(account)
                return (
                  <Pressable
                    key={emoji} accessibilityRole="button" accessibilityLabel={reactionNames[emoji]} accessibilityState={{ selected: active }}
                    onPress={run(() => onReact(row.message, emoji, !active))} style={[styles.reaction, active && styles.active]}
                  ><T style={styles.emoji}>{emoji}</T></Pressable>
                )
              })}
            </View>
          )}
          {row && stored && features.replies && <Row title="Antworten" leading={<Icon name="reply" />} onPress={run(() => onReply(row.message))} />}
          {row && stored && !row.own && <ReportButton section="nachrichten" id={row.message.id} author={row.message.von} />}
          {row && <Row title="Text kopieren" leading={<Icon name="copy" />} onPress={run(() => onCopy(row.message))} />}
        </View>
      </RNHostView>
    </BottomSheet>
  )
}
const styles = StyleSheet.create({
  sheet: { paddingVertical: spacing.md, minHeight: 80 },
  reactions: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  reaction: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.muted },
  active: { backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accent },
  emoji: { fontSize: 24, lineHeight: 32 }
})
