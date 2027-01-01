import { useRef, type ComponentRef } from 'react'
import { Pressable, StyleSheet, TextInput, View } from 'react-native'

import { noteActivity } from '@/data/polling'
import { geist, georgia, morning, useMorning } from '@/theme/morning'
import { isWeb, radius, spacing } from '@/theme/tokens'

import { EditorImages } from './editor-images'
import { Icon } from './icon'
import { MorningIcon } from './morning-icon'
import { T } from './text'

type Input = { label: string; value: string; disabled: boolean; change: (text: string) => void }

export function DiscussionTitle({ label, value, disabled, change }: Input) {
  const { type } = useMorning()
  return (
    <TextInput testID={label} aria-label={label} placeholder={label} placeholderTextColor={morning.muted} maxLength={160}
      selectionColor={morning.accent} onChange={noteActivity} editable={!disabled} value={value} onChangeText={change}
      style={[styles.title, { fontSize: type.title - 5 }]} />
  )
}

const formats = ['Fett', 'Kursiv', 'Link', 'Liste'] as const
const maxLength = 100000

/** Edit the actual Markdown, retaining existing links, mentions and attachment identifiers. */
export function DiscussionBody({ label, value, disabled, change, draftKey, onPicking }: Input & {
  draftKey: string; onPicking: (busy: boolean) => void
}) {
  const input = useRef<ComponentRef<typeof TextInput>>(null)
  const selection = useRef({ start: 0, end: 0 })
  const { type, target, phone, compact } = useMorning()
  const format = (kind: typeof formats[number]) => {
    const { start, end } = selection.current
    const selected = value.slice(start, end)
    const list = kind === 'Liste'
    const prefix = kind === 'Fett' ? '**' : kind === 'Kursiv' ? '*' : kind === 'Link' ? '[' :
      (start > 0 && value[start - 1] !== '\n' ? '\n- ' : '- ')
    const suffix = list ? '' : kind === 'Link' ? '](https://)' : prefix
    const middle = list ? selected.replaceAll('\n', '\n- ') : selected
    const next = value.slice(0, start) + prefix + middle + suffix + value.slice(end)
    if (disabled || next.length > maxLength) return
    change(next)
    const from = start + prefix.length
    const to = from + middle.length
    requestAnimationFrame(() => {
      const field = input.current
      if (!field) return
      field.focus()
      const a = kind === 'Link' && selected ? to + 2 : from
      const b = kind === 'Link' && selected ? to + suffix.length - 1 : to
      if (isWeb) (field as unknown as HTMLTextAreaElement).setSelectionRange(a, b)
      else field.setSelection(a, b)
      selection.current = { start: a, end: b }
    })
  }
  return (
    <View style={styles.editor}>
      <TextInput ref={input} testID={label} aria-label={label} placeholder={label} placeholderTextColor={morning.muted}
        onChange={noteActivity} selectionColor={morning.accent} multiline textAlignVertical="top"
        onSelectionChange={({ nativeEvent }) => { selection.current = nativeEvent.selection }}
        value={value} maxLength={maxLength} editable={!disabled} onChangeText={change}
        style={[styles.body, { minHeight: phone && !compact ? 140 : 164, fontSize: type.body }]} />
      <View style={styles.tools}>
        <EditorImages draftKey={draftKey} disabled={disabled} onPicking={onPicking} />
        <View style={styles.buttons}>
          {formats.map(kind => (
            <Pressable key={kind} accessibilityRole="button" accessibilityLabel={kind} disabled={disabled}
              onPress={() => format(kind)} style={({ pressed }) => [styles.tool, { width: target, height: target }, pressed && styles.active]}>
              {kind === 'Link' ? <Icon name="link" color={morning.muted} size={16} /> :
                kind === 'Liste' ? <MorningIcon name="list" color={morning.muted} size={16} /> :
                  <T color={morning.muted} style={kind === 'Fett' ? styles.bold : styles.italic}>{kind === 'Fett' ? 'B' : 'I'}</T>}
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  )
}
const styles = StyleSheet.create({
  title: { ...georgia(), minHeight: 44, color: morning.text, paddingVertical: spacing.xs, paddingHorizontal: 0, letterSpacing: -0.5 },
  editor: { borderWidth: 1, borderColor: morning.line, borderRadius: radius.lg, padding: spacing.md, backgroundColor: morning.card, gap: spacing.sm },
  body: { ...geist(), color: morning.text, padding: spacing.xs },
  tools: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', gap: spacing.xs, borderTopColor: morning.line, borderTopWidth: 1, paddingTop: spacing.sm },
  buttons: { flexDirection: 'row' },
  tool: { justifyContent: 'center', alignItems: 'center', borderRadius: radius.full },
  active: { backgroundColor: morning.sidebar },
  bold: { ...geist(615), fontSize: 16 },
  italic: { ...georgia(true), fontSize: 18 }
})
