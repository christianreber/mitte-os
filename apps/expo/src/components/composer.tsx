import { useState } from 'react'
import type { ReactNode } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native'
import type { TextInputKeyPressEvent } from 'react-native'

import { pickImages } from '@/data/attachments'
import { setDraft, useDraft } from '@/data/drafts'
import { colors, isWeb, radius, spacing, type } from '@/theme/tokens'

import { IconButton } from './button'
import { Icon } from './icon'
import { showError } from './notice'
import { Photo } from './photo'

type Props = {
  draftKey: string
  placeholder: string
  sendLabel: string
  onSend: () => void
  onTyped?: (text: string) => void
  busy?: boolean
  disabled?: boolean
  above?: ReactNode
  tools?: ReactNode
  toolbar?: ReactNode
  autoFocus?: boolean
}

/** On the web Enter sends and Shift+Enter starts a new line. On phones only the button sends. */
export function Composer({ draftKey, placeholder, sendLabel, onSend, onTyped, busy, disabled, above, tools, toolbar, autoFocus }: Props) {
  const draft = useDraft(draftKey)
  const [picking, setPicking] = useState(false)
  const ready = (!!draft.text.trim() || draft.images.length > 0) && !busy && !disabled

  async function attach() {
    setPicking(true)
    try {
      const { images, error } = await pickImages()
      if (error) showError(error)
      if (images.length) setDraft(draftKey, { images: [...draft.images, ...images].slice(0, 10) })
    } catch {
      showError('Das Bild konnte nicht geöffnet werden.')
    } finally {
      setPicking(false)
    }
  }
  function onKeyPress(event: TextInputKeyPressEvent) {
    if (!isWeb) return
    const key = event.nativeEvent as unknown as KeyboardEvent
    // During composition Enter confirms the suggestion of the input method.
    if (key.key !== 'Enter' || key.shiftKey || key.isComposing) return
    event.preventDefault()
    if (ready) onSend()
  }
  return (
    <View style={styles.frame}>
      {above}
      {draft.images.length > 0 && (
        <View style={styles.images}>
          {draft.images.map(image => (
            <Pressable
              key={image.id} accessibilityRole="button" accessibilityLabel={`${image.name} entfernen`}
              onPress={() => setDraft(draftKey, { images: draft.images.filter(other => other.id !== image.id) })}
            >
              <Photo source={image.preview} style={styles.preview} />
              <View style={styles.remove}><Icon name="close" size={12} color="#ffffff" /></View>
            </Pressable>
          ))}
        </View>
      )}
      <View style={[styles.row, !!toolbar && styles.stacked]}>
        {!toolbar && <IconButton label="Bild anhängen" icon="image" disabled={picking || disabled} onPress={() => { void attach() }} />}
        <TextInput
          multiline autoFocus={autoFocus} value={draft.text} editable={!disabled} placeholder={placeholder} testID="composer" aria-label={placeholder}
          placeholderTextColor={colors.textMuted} selectionColor={colors.accent} style={[styles.input, !!toolbar && styles.prompt]} onKeyPress={onKeyPress}
          rows={isWeb ? Math.min(8, draft.text.split('\n').length) : undefined}
          onChangeText={text => { setDraft(draftKey, { text }); onTyped?.(text) }}
        />
        {tools}
        {toolbar && <View style={styles.tools}>{toolbar}</View>}
        <Pressable
          accessibilityRole="button" testID="send" accessibilityLabel={sendLabel} accessibilityState={{ disabled: !ready }} disabled={!ready}
          onPress={onSend} hitSlop={6} style={({ pressed }) => [styles.send, !ready && styles.inactive, pressed && styles.pressed]}
        >
          {busy ? <ActivityIndicator size="small" color="#ffffff" />
            : <View style={isWeb && styles.up}><Icon name="send" size={18} color="#ffffff" /></View>}
        </Pressable>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  frame: { backgroundColor: colors.card, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.line, padding: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs },
  stacked: { flexWrap: 'wrap', padding: spacing.xs, alignItems: 'center' },
  prompt: { flexBasis: '100%' as const, flexGrow: 0, flexShrink: 0, paddingHorizontal: spacing.sm, minHeight: 40 },
  tools: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  input: {
    flex: 1, minWidth: 0, ...type.body, lineHeight: undefined, color: colors.text, maxHeight: 180,
    paddingTop: isWeb ? 6 : 10, paddingBottom: isWeb ? 6 : 10, paddingHorizontal: spacing.xs,
    ...(isWeb && ({ outlineStyle: 'none', resize: 'none' } as object))
  },
  send: { width: 32, height: 32, margin: isWeb ? 0 : 4, borderRadius: 16, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  up: { transform: [{ rotate: '-90deg' }] },
  inactive: { opacity: 0.35 },
  pressed: { opacity: 0.7 },
  images: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, padding: spacing.sm },
  preview: { width: 64, height: 64, borderRadius: radius.sm },
  remove: { position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: 10, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' }
})
