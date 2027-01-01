import { Menu } from '@base-ui/react/menu'

import type { DiscussionOptionsProps } from './discussion-options'
import { Icon } from './icon'

// Keep Base UI and both contextual menus in one on-demand web bundle.
export { MessageMenu } from './chat/message-menu.web'

type DiscussionMenuProps = DiscussionOptionsProps & { anchor: HTMLButtonElement; onClose: () => void }

export function DiscussionMenu({ busy, items, anchor, onClose }: DiscussionMenuProps) {
  return (
    <Menu.Root defaultOpen modal={false} onOpenChange={open => { if (!open) onClose() }}>
      <Menu.Portal>
        <Menu.Positioner anchor={anchor} className="menu-layer" sideOffset={5} align="end">
          <Menu.Popup className="menu" aria-label="Diskussionsoptionen" finalFocus={() => anchor}>
            {items.map(({ label, icon, toggle }) => (
              <Menu.Item className="menu-item" key={icon} disabled={busy} onClick={toggle}>
                <Icon name={icon} size={16} />{label}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
