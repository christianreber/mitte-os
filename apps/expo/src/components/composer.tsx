import { useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode, Ref } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native'
import type { TextInputInstance, TextInputKeyPressEvent } from 'react-native'

import { pickImages } from '@/data/attachments'
import { setDraft, useDraft } from '@/data/drafts'
import { insertMention, mentionAt, suggestMembers } from '@/domain/mentions'
import type { Mention } from '@/domain/mentions'
import { colors, isWeb, radius, spacing, type } from '@/theme/tokens'

import { IconButton } from './button'
import { enterSends } from './composer-keys'
import { Icon } from './icon'
import { MentionList, mentionOptionId } from './mention-list'
import { showError } from './notice'
import { Photo } from './photo'

export type ComposerHandle = { focus: () => void }
type Props = {
  ref?: Ref<ComposerHandle>
  draftKey: string
  placeholder: string
  sendLabel: string
  onSend: () => void
  onTyped?: (text: string) => void
  busy?: boolean
  disabled?: boolean
  above?: ReactNode
  /** People for the suggestions after an @. Those in `present` come first. */
  mentions?: { members: Mention[]; present: string[] }
  onEscape?: () => void
}

/** With a keyboard Enter sends and Shift+Enter starts a new line. On touch screens only the button sends. */
export function Composer({ ref, draftKey, placeholder, sendLabel, onSend, onTyped, busy, disabled, above, mentions, onEscape }: Props) {
  const draft = useDraft(draftKey)
  const [picking, setPicking] = useState(false)
  const input = useRef<TextInputInstance>(null)
  const nextCursor = useRef<number | null>(null)
  const [cursor, setCursor] = useState(0)
  const [active, setActive] = useState(0)
  /** Place of the @ whose suggestions were closed with Escape. */
  const [closedAt, setClosedAt] = useState<number | null>(null)
  useImperativeHandle(ref, () => ({ focus: () => input.current?.focus() }), [])
  const ready = (!!draft.text.trim() || draft.images.length > 0) && !busy && !disabled

  const open = mentions && !disabled ? mentionAt(draft.text, cursor, draft.mentions) : null
  const suggestions = open && open.start !== closedAt ? suggestMembers(open.query, mentions!.members, mentions!.present) : []
  const marked = suggestions[Math.min(active, suggestions.length - 1)]

  function pick(member: Mention) {
    if (!open) return
    const next = insertMention(draft.text, cursor, open.start, member.name)
    const others = (draft.mentions ?? []).filter(other => other.account !== member.account)
    setDraft(draftKey, { text: next.text, mentions: [...others, member] })
    setCursor(next.cursor)
    setActive(0)
    input.current?.focus()
    nextCursor.current = next.cursor
  }
  // The field moves its cursor to the end when the new text arrives. Correct that before the next key.
  useLayoutEffect(() => {
    const place = nextCursor.current
    if (place === null) return
    nextCursor.current = null
    const field = input.current as (TextInputInstance & Partial<HTMLTextAreaElement>) | null
    if (isWeb) field?.setSelectionRange?.(place, place)
    else field?.setSelection(place, place)
  }, [draft.text])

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
    // During composition the keys belong to the suggestions of the input method.
    if (key.isComposing) return
    if (open && marked) {
      const steps: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 }
      const step = steps[key.key]
      if (step) setActive((suggestions.indexOf(marked) + step + suggestions.length) % suggestions.length)
      else if ((key.key === 'Enter' || key.key === 'Tab') && !key.shiftKey) pick(marked)
      else if (key.key === 'Escape') setClosedAt(open.start)
      if (step || ['Enter', 'Tab', 'Escape'].includes(key.key)) return event.preventDefault()
    }
    if (key.key === 'Escape') return onEscape?.()
    if (key.key !== 'Enter' || key.shiftKey || !enterSends()) return
    event.preventDefault()
    if (ready) onSend()
  }
  return (
    <View style={styles.frame}>
      {suggestions.length > 0 && <MentionList members={suggestions} active={suggestions.indexOf(marked!)} onPick={pick} />}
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
      <View style={styles.row}>
        <IconButton label="Bild anhängen" icon="image" disabled={picking || disabled} onPress={() => { void attach() }} />
        <TextInput
          ref={input} multiline value={draft.text} editable={!disabled} placeholder={placeholder} testID="composer" aria-label={placeholder}
          placeholderTextColor={colors.textMuted} selectionColor={colors.accent} style={styles.input} onKeyPress={onKeyPress}
          {...marked && { 'aria-activedescendant': mentionOptionId(marked.account), 'aria-controls': 'mention-list' }}
          {...mentions && { 'aria-autocomplete': 'list' }}
          onSelectionChange={({ nativeEvent: { selection } }) => setCursor(selection.end)}
          rows={isWeb ? Math.min(8, draft.text.split('\n').length) : undefined}
          onChangeText={text => {
            setDraft(draftKey, { text })
            setActive(0)
            if (closedAt !== null && text[closedAt] !== '@') setClosedAt(null)
            onTyped?.(text)
          }}
        />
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
