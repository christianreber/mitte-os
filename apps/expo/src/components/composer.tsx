import type { ReactNode } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'

import { setDraft, useDraft } from '@/data/drafts'
import { morning, useMorning } from '@/theme/morning'
import { colors, radius, spacing, useDensity } from '@/theme/tokens'

import { IconButton } from './button'
import { useEditorFiles } from './editor-images'
import { Icon } from './icon'
import { MorningIcon } from './morning-icon'
import { Photo } from './photo'
import { AttachPoll, type PollAttachment } from './poll-attachment'
import { T } from './text'
import { WritingField } from './writing-field'

type Props = {
  draftKey: string
  placeholder: string
  shortPlaceholder?: string
  sendLabel: string
  onSend: () => void
  onTyped?: (text: string) => void
  busy?: boolean
  disabled?: boolean
  above?: ReactNode
  extraAction?: ReactNode
  poll?: PollAttachment
}

/** Only chat sends on Enter. Comments and replies use Command/Control + Enter. */
export function Composer({ draftKey, placeholder, shortPlaceholder, sendLabel, onSend, onTyped, busy, disabled, above, extraAction, poll }: Props) {
  const { compact, iconButton } = useDensity()
  const { phone } = useMorning()
  const draft = useDraft(draftKey)
  const { picking, attach } = useEditorFiles(draftKey)
  const ready = (!!draft.text.trim() || draft.images.length > 0 || !!(poll?.optionalText && poll.value)) && !busy && !disabled && !picking

  return (
    <View nativeID={compact ? 'desktop-composer' : undefined} style={[styles.frame, compact ? styles.desktop : styles.shadow]}>
      {above}
      {poll?.value && <View style={styles.summary}>
        <Icon name="poll" color={colors.accent} />
        <T numberOfLines={1} style={styles.title}>{poll.value.title}</T>
        <IconButton label="Umfrage entfernen" icon="close" disabled={busy || disabled} onPress={() => poll.onChange(undefined)} />
      </View>}
      {draft.images.length > 0 && (
        <View style={styles.images}>
          {draft.images.map(image => (
            <Pressable
              key={image.id} accessibilityRole="button" accessibilityLabel={`${image.name} entfernen`}
              onPress={() => setDraft(draftKey, { images: draft.images.filter(other => other.id !== image.id) })}
            >
              {image.preview ? <Photo source={image.preview} style={styles.preview} />
                : <View style={styles.preview}>
                  <Icon name={image.format.startsWith('video/') ? 'video' : 'document'} />
                  <T variant="small" numberOfLines={1}>{image.name}</T>
                </View>}
              <View style={styles.remove}><Icon name="close" size={12} color={colors.onAccent} /></View>
            </Pressable>
          ))}
        </View>
      )}
      <WritingField key={draftKey} draftKey={draftKey} label={placeholder} value={draft.text} disabled={!!disabled}
        change={text => { setDraft(draftKey, { text }); onTyped?.(text) }}
        composer={{
          placeholder: phone && shortPlaceholder ? shortPlaceholder : placeholder,
          chat: draftKey.startsWith('messages/'),
          send: () => { if (ready) onSend() },
          picking: picking || !!busy,
          attach,
          prefix: <>
            {poll && <AttachPoll poll={poll} disabled={disabled || busy || picking} />}
            {extraAction}
          </>,
          suffix: <Pressable
            accessibilityRole="button" testID="send" accessibilityLabel={sendLabel} accessibilityState={{ disabled: !ready }} disabled={!ready}
            onPress={onSend} hitSlop={6} style={({ pressed }) => [styles.send, iconButton, !ready && (compact ? styles.idle : styles.inactive), pressed && styles.pressed]}
          >
            {busy ? <ActivityIndicator size="small" color={compact ? colors.textMuted : colors.onAccent} />
              : <MorningIcon name="arrowUp" size={18} color={compact && !ready ? morning.muted : morning.white} />}
          </Pressable>
        }} />
    </View>
  )
}

const styles = StyleSheet.create({
  frame: { backgroundColor: morning.card, borderRadius: 22, borderWidth: 1, borderColor: morning.line, padding: spacing.xs },
  desktop: { borderRadius: radius.lg },
  shadow: { boxShadow: '0px 2px 9px #32221015' },
  send: { borderRadius: radius.full, backgroundColor: morning.accent, alignItems: 'center', justifyContent: 'center' },
  idle: { backgroundColor: morning.sidebar },
  inactive: { opacity: 0.35 },
  pressed: { opacity: 0.7 },
  images: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, padding: spacing.sm },
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingLeft: spacing.sm },
  title: { flex: 1, minWidth: 0 },
  preview: { width: 64, height: 64, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.muted },
  remove: { position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' }
})
