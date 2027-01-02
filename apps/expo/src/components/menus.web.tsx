import { Menu } from '@base-ui/react/menu'
import { useId, type ReactNode } from 'react'

import type { ComposerOption } from './composer-menu'
import type { DiscussionOptionsProps } from './discussion-options'
import { Icon } from './icon'
import { MorningIcon } from './morning-icon'

// Keep Base UI and the contextual menus in one on-demand web bundle.
export { MessageMenu } from './chat/message-menu.web'

type Anchor = { anchor: HTMLButtonElement; onClose: () => void }

function Popup({ anchor, onClose, label, composer, children }: Anchor & { label: string; composer?: boolean; children: ReactNode }) {
  return (
    <Menu.Root defaultOpen modal={false} onOpenChange={open => { if (!open) onClose() }}>
      <Menu.Portal>
        <Menu.Positioner anchor={anchor} className="menu-layer" sideOffset={5} align={composer ? 'start' : 'end'}>
          <Menu.Popup className={composer ? 'menu composer-menu' : 'menu'} aria-label={label} finalFocus={() => anchor}>
            {children}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

export function ComposerPopup({ options, disabled, ...props }: Anchor & { options: ComposerOption[]; disabled?: boolean }) {
  const formats = useId()
  return <Popup {...props} label="Hinzufügen" composer>
    {options.map(({ label, icon, run }) => (
      <Menu.Item className="menu-item" key={label} aria-label={label}
        aria-describedby={icon === 'document' ? formats : undefined} disabled={disabled} onClick={run}>
        <MorningIcon name={icon === 'document' ? 'sidebar' : icon} size={16} />
        <span>{label}{icon === 'document' && <small id={formats}>Bild, PDF, Video oder .md</small>}</span>
      </Menu.Item>
    ))}
  </Popup>
}

export function DiscussionMenu({ reply, onReport, ...props }: Anchor & DiscussionOptionsProps) {
  return <Popup {...props}>
    {reply?.onEdit && <Menu.Item className="menu-item" onClick={reply.onEdit}>
      <Icon name="edit" size={16} />Bearbeiten
    </Menu.Item>}
    {onReport && <Menu.Item className="menu-item" onClick={onReport}>
      <Icon name="warning" size={16} />Melden
    </Menu.Item>}
    {reply?.onDelete && <Menu.Item className="menu-item report" onClick={reply.onDelete}>
      <Icon name="trash" size={16} />Löschen
    </Menu.Item>}
  </Popup>
}
