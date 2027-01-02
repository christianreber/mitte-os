import { useImperativeHandle, useMemo, useRef, type ComponentRef, type Ref } from 'react'
import { Text, TextInput } from 'react-native'

import type { PickedImage } from '@/data/attachments'
import { useWorkspace } from '@/data/workspace'
import { referenceTitle } from '@/domain/reference-title'
import type { Edit, Selection } from '@/domain/writing'
import { writingView } from '@/domain/writing-view'
import { geist, morning, useMorning } from '@/theme/morning'

export type InputHandle = { select: (range: Selection) => void }
export type InputProps = {
  ref: Ref<InputHandle>
  label: string
  placeholder: string
  value: string
  disabled: boolean
  composer: boolean
  images: PickedImage[]
  list?: { id: string; active: number }
  onDismiss: () => void
  onFiles?: (files: File[], at?: number) => void
  onEdit: (edit: Edit) => void
  onUndo: (redo: boolean) => void
  onSelect: (range: Selection) => void
  onKey: (key: string, modifier: boolean) => boolean
}

export function WritingInput({ ref, label, placeholder, value, disabled, composer, onEdit, onSelect }: InputProps) {
  const field = useRef<ComponentRef<typeof TextInput>>(null)
  const { type, phone } = useMorning()
  const { data, profile } = useWorkspace()
  const model = useMemo(() => writingView(value, href => referenceTitle(href, data, profile), true), [value, data, profile])
  const caret = useRef(0)
  useImperativeHandle(ref, () => ({
    select: ({ start, end }) => {
      field.current?.focus()
      field.current?.setSelection(model.display(start), model.display(end))
    }
  }))
  return (
    <TextInput ref={field} testID={composer ? 'composer' : label} aria-label={label} placeholder={placeholder}
      placeholderTextColor={morning.muted} selectionColor={morning.accent} multiline textAlignVertical="top"
      onSelectionChange={({ nativeEvent }) => {
        const { start, end } = nativeEvent.selection
        caret.current = end
        onSelect({ start: model.original(start, start !== end), end: model.original(end) })
      }}
      maxLength={100000} editable={!disabled}
      onChangeText={text => {
        const end = Math.max(0, Math.min(text.length, caret.current + text.length - model.text.length))
        onEdit(model.edit(text, end))
      }}
      style={[{ ...geist(), color: morning.text, padding: 4, fontSize: type.body },
        composer ? { flex: 1, minWidth: 0, maxHeight: 180, paddingVertical: 10 } : { minHeight: phone ? 140 : 164 }]}>
      <Text>{model.parts.map((part, index) => (
        <Text key={index} style={[
          (part.tag === 'strong' || part.style === 'heading') && geist(615),
          (part.tag === 'em' || part.style === 'quote') && { fontStyle: 'italic' },
          (part.href || part.media) && { color: morning.accent }
        ]}>{part.content}</Text>
      ))}</Text>
    </TextInput>
  )
}
