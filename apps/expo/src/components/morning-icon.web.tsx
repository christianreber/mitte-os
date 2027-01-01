import { morning } from '@/theme/morning'

import { outlines, type IconProps } from './morning-paths'
export { Wordmark } from './wordmark'

// Keep the SVG in the document. The service blocks styles injected by expo-image.
export function MorningIcon({ name, size = 18, color = morning.text }: IconProps) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color}
      strokeWidth={1.65} strokeLinecap="round" strokeLinejoin="round" className="icon">
      <path d={outlines[name]} />
    </svg>
  )
}
