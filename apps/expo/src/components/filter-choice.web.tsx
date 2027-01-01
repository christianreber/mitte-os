import { morning, useMorning } from '@/theme/morning'

import type { ChoiceProps } from './choice'

/** Keep the platform picker and its keyboard behavior inside a compact toolbar. */
export function FilterChoice({ label, options, value, onChange }: ChoiceProps) {
  const { type, target, compact } = useMorning()
  return (
    <select aria-label={label} value={value} onChange={event => onChange(event.target.value)} style={{
      minHeight: target, minWidth: 0, maxWidth: '100%', width: 'auto', textOverflow: 'ellipsis',
      backgroundColor: morning.card, color: morning.text, border: '1px solid ' + morning.line,
      borderRadius: 999, padding: '4px 10px', cursor: 'pointer',
      fontFamily: 'Geist, system-ui, sans-serif', fontWeight: 525, fontSize: compact ? type.action : 16
    }}>
      {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  )
}
