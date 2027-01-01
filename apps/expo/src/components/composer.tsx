import type { ReactNode } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native'
import type { TextInputKeyPressEvent } from 'react-native'

import { noteActivity } from '@/data/polling'
import { setDraft, useDraft } from '@/data/drafts'
import { geist, morning, useMorning } from '@/theme/morning'
import { colors, isWeb, radius, spacing, useDensity } from '@/theme/tokens'

import { IconButton } from './button'
import { useEditorFiles } from './editor-images'
import { Icon } from './icon'
import { MorningIcon } from './morning-icon'
import { Photo } from './photo'
import { AttachPoll, type PollAttachment } from './poll-attachment'
import { T } from './text'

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

/** On the web Enter sends and Shift+Enter starts a new line. On phones only the button sends. */
export function Composer({ draftKey, placeholder, shortPlaceholder, sendLabel, onSend, onTyped, busy, disabled, above, extraAction, poll }: Props) {
  const { compact, type, iconButton } = useDensity()
  const { phone } = useMorning()
  const draft = useDraft(draftKey)
  const { picking, attach } = useEditorFiles(draftKey)
  const ready = (!!draft.text.trim() || draft.images.length > 0 || !!(poll?.optionalText && poll.value)) && !busy && !disabled && !picking

  function onKeyPress(event: TextInputKeyPressEvent) {
    if (!isWeb) return
    const key = event.nativeEvent as unknown as KeyboardEvent
    // During composition Enter confirms the suggestion of the input method.
    if (key.key !== 'Enter' || key.shiftKey || key.isComposing) return
    event.preventDefault()
    if (ready) onSend()
  }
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
      <View style={styles.row}>
        <IconButton label={isWeb ? 'Datei anhängen' : 'Bild anhängen'} icon="add" color={morning.text} disabled={picking || disabled || busy} onPress={() => { void attach() }} />
        {poll && <AttachPoll poll={poll} disabled={disabled || busy || picking} />}
        {extraAction}
        <TextInput
          onChange={noteActivity}
          multiline value={draft.text} editable={!disabled} testID="composer" aria-label={placeholder}
          placeholder={phone && shortPlaceholder ? shortPlaceholder : placeholder}
          placeholderTextColor={colors.textMuted} selectionColor={colors.accent} style={[type.body, styles.input, compact && styles.compact]} onKeyPress={onKeyPress}
          rows={isWeb ? Math.min(8, draft.text.split('\n').length) : undefined}
          onChangeText={text => { setDraft(draftKey, { text }); onTyped?.(text) }}
        />
        <Pressable
          accessibilityRole="button" testID="send" accessibilityLabel={sendLabel} accessibilityState={{ disabled: !ready }} disabled={!ready}
          onPress={onSend} hitSlop={6} style={({ pressed }) => [styles.send, iconButton, !ready && (compact ? styles.idle : styles.inactive), pressed && styles.pressed]}
        >
          {busy ? <ActivityIndicator size="small" color={compact ? colors.textMuted : colors.onAccent} />
            : <MorningIcon name="arrowUp" size={18} color={compact && !ready ? morning.muted : morning.white} />}
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  frame: { backgroundColor: morning.card, borderRadius: 22, borderWidth: 1, borderColor: morning.line, padding: spacing.xs },
  desktop: { borderRadius: radius.lg },
  shadow: { boxShadow: '0px 2px 9px #32221015' },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs },
  input: {
    ...geist(), flex: 1, minWidth: 0, color: morning.text, maxHeight: 180,
    paddingVertical: 10, paddingHorizontal: spacing.xs,
    ...(isWeb && ({ outlineStyle: 'none', resize: 'none' } as object))
  },
  compact: { paddingVertical: 6 },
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
