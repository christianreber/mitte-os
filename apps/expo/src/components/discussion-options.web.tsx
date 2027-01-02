import { useState } from 'react'

import type { DiscussionOptionsProps } from './discussion-options'
import { showError } from './notice'

type Popup = { anchor: HTMLButtonElement; Menu: typeof import('./menus.web').DiscussionMenu }

export function DiscussionOptions(props: DiscussionOptionsProps) {
  const [popup, setPopup] = useState<Popup>()
  async function show(anchor: HTMLButtonElement) {
    anchor.focus({ preventScroll: true })
    try {
      const { DiscussionMenu } = await import('./menus.web')
      if (document.activeElement === anchor) setPopup({ anchor, Menu: DiscussionMenu })
    } catch { showError('Das Menü konnte nicht geladen werden. Bitte versuche es erneut.') }
  }

  return (
    <>
      <button type="button" className="action discussion-options" aria-label={props.label} title={props.label}
        data-reply={props.reply ? true : undefined} aria-haspopup="menu" aria-expanded={!!popup}
        onClick={event => popup ? setPopup(undefined) : void show(event.currentTarget)}>
        <span aria-hidden="true" className="message-more">•••</span>
      </button>
      {popup && <popup.Menu {...props} anchor={popup.anchor} onClose={() => setPopup(undefined)} />}
    </>
  )
}
