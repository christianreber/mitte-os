import { colors } from '@/theme/tokens'

import { icons } from './icon-names'
import type { IconProps } from './icon-names'

// Standalone Metro previews do not include the web service's inline sprite.
const sprite = typeof document !== 'undefined' && document.getElementById('workspace-icons')
  ? '#workspace-icon-' : '/os/icons/hugeicons.svg#'

export function Icon({ name, size = 18, color = colors.text }: IconProps) {
  const icon = icons[name]
  return (
    <svg
      aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color}
      strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" className="icon"
    >
      {'path' in icon ? <path d={icon.path} /> : <use href={sprite + icon.web} />}
    </svg>
  )
}
