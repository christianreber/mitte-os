import type { ComposerOption } from './composer-menu'
import { MorningIcon } from './morning-icon'
import { useActionMenu } from './use-action-menu.web'

export function ComposerOptions({ options, disabled }: { options: ComposerOption[]; disabled?: boolean }) {
  const { popup, close, trigger } = useActionMenu()
  return <>
    <button type="button" className="action composer-add" disabled={disabled} aria-label="Hinzufügen" title="Hinzufügen" {...trigger}>
      <MorningIcon name="add" size={20} />
    </button>
    {popup && <popup.menus.ComposerPopup anchor={popup.anchor} options={options} disabled={disabled} onClose={close} />}
  </>
}
