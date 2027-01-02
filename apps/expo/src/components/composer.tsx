import { useState, type ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { setDraft, useDraft } from '@/data/drafts'
import { morning, useMorning } from '@/theme/morning'
import { radius, spacing, useDensity } from '@/theme/tokens'

import { Button, IconButton } from './button'
import type { ComposerActions } from './composer-menu'
import { MorningIcon } from './morning-icon'
import { T } from './text'
import { WritingField } from './writing-field'

type Props = Omit<ComposerActions, 'addPoll'> & {
  draftKey: string
  placeholder: string
  shortPlaceholder?: string
  sendLabel: string
  onSend: () => void
  onTyped?: (text: string) => void
  busy?: boolean
  disabled?: boolean
  above?: ReactNode
}

/** Only chat sends on Enter. Comments and replies use Command/Control + Enter. */
export function Composer({ draftKey, placeholder, shortPlaceholder, sendLabel, onSend, onTyped, busy, disabled, above, source, meetings, poll }: Props) {
  const { compact } = useDensity()
  const { phone } = useMorning()
  const draft = useDraft(draftKey)
  const [picking, setPicking] = useState(false)
  const ready = (!!draft.text.trim() || draft.images.length > 0 || !!(poll?.optionalText && poll.value)) && !busy && !disabled && !picking

  return (
    <View nativeID={compact ? 'desktop-composer' : undefined} style={[styles.frame, compact ? styles.desktop : styles.shadow]}>
      {above}
      {poll?.value && <View style={styles.summary}>
        <T numberOfLines={1} style={styles.title}>{poll.value.title}</T>
        <IconButton label="Umfrage entfernen" icon="close" disabled={busy || disabled} onPress={() => poll.onChange(undefined)} />
      </View>}
      <WritingField key={draftKey} draftKey={draftKey} label={placeholder} value={draft.text} disabled={!!disabled}
        change={text => { setDraft(draftKey, { text }); onTyped?.(text) }}
        onPicking={setPicking} actions={{ source, meetings, poll }}
        composer={{
          placeholder: phone && shortPlaceholder ? shortPlaceholder : placeholder,
          chat: draftKey.startsWith('messages/'),
          send: () => { if (ready) onSend() },
          picking: picking || !!busy,
          suffix: <Button testID="send" label={sendLabel} iconOnly busy={busy} disabled={!ready} onPress={onSend} hitSlop={6}
            icon={<MorningIcon name="arrowUp" size={18} color={compact && !ready ? morning.muted : morning.white} />} />
        }} />
    </View>
  )
}

const styles = StyleSheet.create({
  frame: { backgroundColor: morning.card, borderRadius: 22, borderWidth: 1, borderColor: morning.line, padding: spacing.xs },
  desktop: { borderRadius: radius.lg },
  shadow: { boxShadow: '0px 2px 9px #32221015' },
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingLeft: spacing.sm },
  title: { flex: 1, minWidth: 0 },
})
