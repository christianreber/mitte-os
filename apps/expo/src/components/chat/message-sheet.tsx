import { BottomSheet, RNHostView } from '@expo/ui'
import { useState } from 'react'
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native'

import { tapFeedback } from '@/components/haptics'
import { Icon } from '@/components/icon'
import { Row } from '@/components/list'
import { T } from '@/components/text'
import { reactionEmojis, reactionNames } from '@/domain/chat'
import { colors, spacing } from '@/theme/tokens'

import { MessageDetails, ReportForm } from './message-details'
import { canReport, isStored } from './types'
import type { ChatFeatures, ChatHandlers, ChatMessage } from './types'

export type SheetView = 'actions' | 'details' | 'report'
type Props = ChatHandlers & { row: ChatMessage | null; start: SheetView; features: ChatFeatures; account: number; onClose: () => void }

/** The sheet of the operating system: SwiftUI on iOS and Material 3 on Android. */
export function MessageSheet({ row, onClose, ...props }: Props) {
  // The sheet takes the size of its content, so the content needs a width. Tablets keep it narrow.
  const { width } = useWindowDimensions()
  return (
    <BottomSheet isPresented={!!row} onDismiss={onClose}>
      <RNHostView matchContents>
        <View style={[styles.sheet, { width: Math.min(width - sheetInset, 600) }]}>{row && <SheetContent key={row.message.id} row={row} onClose={onClose} {...props} />}</View>
      </RNHostView>
    </BottomSheet>
  )
}

/** Details and the report replace the actions in the same sheet, a second one could not open while the first one closes. */
function SheetContent({ row, start, features, account, onClose, onReply, onReact, onCopy }: Props & { row: ChatMessage }) {
  const [view, setView] = useState(start)
  const { message } = row
  const stored = isStored(row)
  const run = (action: () => void) => () => { tapFeedback(); onClose(); action() }
  if (view !== 'actions') {
    return (
      <View style={styles.page}>
        <T variant="heading" role="heading">{view === 'details' ? 'Details zur Nachricht' : 'Nachricht melden'}</T>
        {view === 'details' ? <MessageDetails row={row} /> : <ReportForm row={row} onClose={onClose} />}
      </View>
    )
  }
  return (
    <>
      {stored && features.reactions && (
        <View style={styles.reactions}>
          {reactionEmojis.map(emoji => {
            const active = !!row.reactions.find(([sign]) => sign === emoji)?.[1].includes(account)
            return (
              <Pressable
                key={emoji} accessibilityRole="button" accessibilityLabel={reactionNames[emoji]} accessibilityState={{ selected: active }}
                onPress={run(() => onReact(message, emoji, !active))} style={[styles.reaction, active && styles.active]}
              ><T style={styles.emoji}>{emoji}</T></Pressable>
            )
          })}
        </View>
      )}
      {stored && features.replies && <Row title="Antworten" leading={<Icon name="reply" />} onPress={run(() => onReply(message))} />}
      <Row title="Text kopieren" leading={<Icon name="copy" />} onPress={run(() => onCopy(message))} />
      <Row title="Details anzeigen" leading={<Icon name="info" />} onPress={() => setView('details')} />
      {canReport(row, features) && <Row title="Nachricht melden" leading={<Icon name="report" />} onPress={() => setView('report')} />}
    </>
  )
}
const sheetInset = 24
const styles = StyleSheet.create({
  sheet: { paddingVertical: spacing.md, minHeight: 80 },
  page: { gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  reactions: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  reaction: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.muted },
  active: { backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accent },
  emoji: { fontSize: 24, lineHeight: 32 }
})
