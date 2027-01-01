import { Dialog } from '@base-ui/react/dialog'

import { Icon } from '@/components/icon'

import { MessageDetails, ReportForm } from './message-details'
import type { ChatMessage } from './types'

export type DialogState = { row: ChatMessage; view: 'details' | 'report' }
type Props = { state: DialogState | null; onClose: () => void }

/** Only for the web. Phones show both views in the sheet of the message. */
export function MessageDialog({ state, onClose }: Props) {
  return (
    <Dialog.Root open={!!state} onOpenChange={open => { if (!open) onClose() }}>
      <Dialog.Portal>
        <Dialog.Backdrop className="dialog-backdrop" />
        <Dialog.Popup className="dialog">
          <div className="dialog-head">
            <Dialog.Title className="dialog-title">{state?.view === 'report' ? 'Nachricht melden' : 'Details zur Nachricht'}</Dialog.Title>
            <Dialog.Close className="action" aria-label="Schließen"><Icon name="close" size={16} /></Dialog.Close>
          </div>
          {state?.view === 'details' && <MessageDetails row={state.row} />}
          {state?.view === 'report' && <ReportForm row={state.row} onClose={onClose} />}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
