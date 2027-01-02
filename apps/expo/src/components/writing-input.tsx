import { useImperativeHandle, useRef, type ComponentRef, type Ref } from 'react'
import { TextInput } from 'react-native'

import type { Edit, Selection } from '@/domain/writing'
import { geist, morning, useMorning } from '@/theme/morning'

export type InputHandle = { select: (range: Selection) => void }
export type InputProps = {
  ref: Ref<InputHandle>
  label: string
  placeholder: string
  value: string
  disabled: boolean
  composer: boolean
  source: boolean
  onEdit: (edit: Edit) => void
  onUndo: (redo: boolean) => void
  onSelect: (range: Selection) => void
  onKey: (key: string, modifier: boolean) => boolean
}

export function WritingInput({ ref, label, placeholder, value, disabled, composer, onEdit, onSelect }: InputProps) {
  const field = useRef<ComponentRef<typeof TextInput>>(null)
  const { type, phone } = useMorning()
  useImperativeHandle(ref, () => ({
    select: ({ start, end }) => {
      field.current?.focus()
      field.current?.setSelection(start, end)
    }
  }))
  return (
    <TextInput ref={field} testID={composer ? 'composer' : label} aria-label={label} placeholder={placeholder}
      placeholderTextColor={morning.muted} selectionColor={morning.accent} multiline textAlignVertical="top"
      onSelectionChange={({ nativeEvent }) => onSelect(nativeEvent.selection)}
      maxLength={100000} editable={!disabled} value={value}
      onChangeText={text => onEdit({ text, selection: { start: text.length, end: text.length } })}
      style={[{ ...geist(), color: morning.text, padding: 4, fontSize: type.body },
        composer ? { flex: 1, minWidth: 0, maxHeight: 180, paddingVertical: 10 } : { minHeight: phone ? 140 : 164 }]} />
  )
}
