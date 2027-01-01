import { Menu } from '@base-ui/react/menu'

import { Icon } from '@/components/icon'
import { useWorkspace } from '@/data/workspace'
import { reactionEmojis, reactionNames } from '@/domain/chat'

import type { ChatFeatures, ChatHandlers, ChatMessage } from './types'

type Props = Pick<ChatHandlers, 'onReact' | 'onCopy' | 'onReply'> & {
  row: ChatMessage
  anchor: HTMLButtonElement
  features: ChatFeatures
  account: number
  onReport: () => void
  onClose: () => void
}

/** One popup for the selected message. Base UI handles keyboard navigation and dismissal. */
export function MessageMenu({ row, anchor, features, account, onReact, onCopy, onReply, onReport, onClose }: Props) {
  const { profile } = useWorkspace()
  const { message } = row
  const stored = row.delivery !== 'sending' && row.delivery !== 'failed'
  return (
    <Menu.Root defaultOpen modal={false} onOpenChange={open => { if (!open) onClose() }}>
      <Menu.Portal>
        <Menu.Positioner anchor={anchor} sideOffset={6} align={row.own ? 'end' : 'start'} className="menu-layer">
          <Menu.Popup className="menu" aria-label="Weitere Aktionen" finalFocus={() => anchor}>
            {stored && features.reactions && (
              <div className="menu-reactions">
                {reactionEmojis.map(emoji => {
                  const active = !!row.reactions.find(([sign]) => sign === emoji)?.[1].includes(account)
                  return (
                    <Menu.CheckboxItem
                      key={emoji} checked={active} closeOnClick aria-label={reactionNames[emoji]} className="menu-reaction"
                      onCheckedChange={next => onReact(message, emoji, next)}
                    >{emoji}</Menu.CheckboxItem>
                  )
                })}
              </div>
            )}
            {stored && features.replies && <Menu.Item className="menu-item" onClick={() => onReply(message)}>
              <Icon name="reply" size={16} />Antworten
            </Menu.Item>}
            <Menu.Item className="menu-item" onClick={() => onCopy(message)}><Icon name="copy" size={16} />Text kopieren</Menu.Item>
            {profile.sperren && !row.own && stored && <Menu.Item className="menu-item report" onClick={onReport}>
              <Icon name="warning" size={16} />Nachricht melden
            </Menu.Item>}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
