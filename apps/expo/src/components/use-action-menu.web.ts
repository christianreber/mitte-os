import { useState, type MouseEvent, type KeyboardEvent } from 'react'

import { showError } from './notice'

type Popup = { anchor: HTMLButtonElement; menus: typeof import('./menus.web') }

// Load Base UI once, only when requested. A late import must not reopen an abandoned menu.
export function useActionMenu() {
  const [popup, setPopup] = useState<Popup>()
  const close = () => setPopup(undefined)
  async function show(anchor: HTMLButtonElement) {
    anchor.focus({ preventScroll: true })
    try {
      const menus = await import('./menus.web')
      if (document.activeElement === anchor) setPopup({ anchor, menus })
    } catch { showError('Das Menü konnte nicht geladen werden. Bitte versuche es erneut.') }
  }

  return { popup, close, trigger: {
    'aria-haspopup': 'menu' as const,
    'aria-expanded': !!popup,
    onClick: (event: MouseEvent<HTMLButtonElement>) => popup ? close() : void show(event.currentTarget),
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      if (!popup && event.key === 'ArrowDown') {
        event.preventDefault()
        void show(event.currentTarget)
      }
    }
  } }
}
