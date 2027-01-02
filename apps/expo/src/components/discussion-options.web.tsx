import type { DiscussionOptionsProps } from './discussion-options'
import { useActionMenu } from './use-action-menu.web'

export function DiscussionOptions(props: DiscussionOptionsProps) {
  const { popup, close, trigger } = useActionMenu()
  return (
    <>
      <button type="button" className="action discussion-options" aria-label={props.label} title={props.label}
        data-reply={props.reply ? true : undefined} {...trigger}>
        <span aria-hidden="true" className="message-more">•••</span>
      </button>
      {popup && <popup.menus.DiscussionMenu {...props} anchor={popup.anchor} onClose={close} />}
    </>
  )
}
