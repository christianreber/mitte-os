import type { DateFieldProps } from './date-field'

export function DateField({ label, value, onChange, time, maximum, disabled }: DateFieldProps) {
  return (
    <label className="choice">
      {label}
      <input type={time ? 'datetime-local' : 'date'} disabled={disabled} max={maximum} value={value}
        onChange={event => onChange(event.target.value)} />
    </label>
  )
}
