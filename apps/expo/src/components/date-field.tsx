import { Field } from './form'

export type DateFieldProps = {
  label: string; value: string; onChange: (value: string) => void; time?: boolean; maximum?: string; disabled?: boolean
}

export function DateField({ label, value, onChange, time, disabled }: DateFieldProps) {
  return (
    <Field label={label + (time ? ' · JJJJ-MM-TT HH:MM' : ' · JJJJ-MM-TT')} value={value.replace('T', ' ')}
      editable={!disabled} autoCorrect={false} onChangeText={text => onChange(text.replace(' ', 'T'))} />
  )
}
