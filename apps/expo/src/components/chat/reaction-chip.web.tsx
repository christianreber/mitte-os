import { Tooltip } from '@base-ui/react/tooltip'

import { reactionNames } from '@/domain/chat'
import { joinNames } from '@/domain/conversations'

import type { ReactionChipProps } from './reaction-chip'

/** Hover and keyboard focus show who reacted. On touch screens the details list the names. */
export function ReactionChip({ emoji, names, active, onPress }: ReactionChipProps) {
  const label = reactionNames[emoji] ?? emoji
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        delay={250} closeOnClick={false} className={`reaction${active ? ' active' : ''}`} aria-pressed={active}
        aria-label={`${label}: ${names.join(', ')}`} onClick={onPress}
      >{emoji}{names.length > 1 && <span className="reaction-count">{names.length}</span>}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={6} className="menu-layer">
          <Tooltip.Popup className="tooltip"><strong>{label}</strong> {joinNames(names)}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}
