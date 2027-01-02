import { Menu } from '@base-ui/react/menu'

import type { DiscussionOptionsProps } from './discussion-options'
import { Icon } from './icon'

// Keep Base UI and both contextual menus in one on-demand web bundle.
export { MessageMenu } from './chat/message-menu.web'

type DiscussionMenuProps = DiscussionOptionsProps & { anchor: HTMLButtonElement; onClose: () => void }

export function DiscussionMenu({ label, reply, onReport, anchor, onClose }: DiscussionMenuProps) {
  return (
    <Menu.Root defaultOpen modal={false} onOpenChange={open => { if (!open) onClose() }}>
      <Menu.Portal>
        <Menu.Positioner anchor={anchor} className="menu-layer" sideOffset={5} align="end">
          <Menu.Popup className="menu" aria-label={label} finalFocus={() => anchor}>
            {reply?.onEdit && <Menu.Item className="menu-item" onClick={reply.onEdit}>
              <Icon name="edit" size={16} />Bearbeiten
            </Menu.Item>}
            {onReport && <Menu.Item className="menu-item" onClick={onReport}>
              <Icon name="warning" size={16} />Melden
            </Menu.Item>}
            {reply?.onDelete && <Menu.Item className="menu-item report" onClick={reply.onDelete}>
              <Icon name="trash" size={16} />Löschen
            </Menu.Item>}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
