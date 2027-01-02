import { useState, type ReactNode } from 'react'

import { useFormDraft } from '@/data/drafts'
import type { SaveResult } from '@/data/workspace'
import type { Comment as Entry } from '@/domain/types'
import { colors } from '@/theme/tokens'

import { Actions, Button } from './button'
import { Comment, type CommentProps } from './comment'
import { showError } from './notice'
import { T } from './text'
import { WritingField } from './writing-field'

type Props = Pick<CommentProps, 'comment' | 'quote' | 'report'> & {
  noun: 'Antwort' | 'Kommentar'
  draftKey: string
  editable: boolean
  removable: boolean
  /** Without a text, the entry is deleted for everyone. */
  revise: (original: Entry, text: string | null) => Promise<SaveResult>
  /** Hidden while the author edits or confirms the deletion. */
  actions?: ReactNode
  children?: ReactNode
}

/** Replies and comments offer the same menu, editor and confirmation in place. */
export function RevisableComment({ comment, quote, report, noun, draftKey, editable, removable, revise, actions, children }: Props) {
  const [dialog, setDialog] = useState<'edit' | 'delete'>()
  const [busy, setBusy] = useState(false)
  const [draft, set, clear] = useFormDraft(draftKey, { original: comment, text: comment.inhalt })
  const reply = noun === 'Antwort'
  const changed = draft.original.inhalt !== comment.inhalt
  const ready = !changed && (dialog === 'delete' ? removable : editable && !!draft.text.trim() && draft.text !== comment.inhalt)
  const open = (next: 'edit' | 'delete') => () => { set(draft); setDialog(next) }
  function close() {
    clear()
    setDialog(undefined)
  }
  async function submit() {
    if (busy || !ready) return
    setBusy(true)
    const result = await revise(draft.original, dialog === 'delete' ? null : draft.text)
    setBusy(false)
    if (!result.ok) return showError(result.message)
    close()
  }
  return (
    <Comment comment={comment} quote={quote} label={noun + 'optionen'} report={dialog ? undefined : report}
      actions={{ onEdit: !dialog && editable ? open('edit') : undefined, onDelete: !dialog && removable ? open('delete') : undefined }}>
      {children}
      {dialog ? <>
        {dialog === 'edit'
          ? <WritingField label={noun + ' bearbeiten'} value={draft.text} disabled={busy} change={text => set({ ...draft, text })} />
          : <T>{reply ? 'Diese Antwort' : 'Diesen Kommentar'} mit allen Anhängen für alle Mitglieder löschen?</T>}
        {!busy && changed && <T role="alert" color={colors.warning}>{reply ? 'Die Antwort' : 'Der Kommentar'} wurde inzwischen bearbeitet.</T>}
        <Actions>
          <Button label="Abbrechen" variant="plain" disabled={busy} onPress={close} />
          <Button label={dialog === 'edit' ? 'Änderungen speichern' : 'Für alle löschen'} disabled={!ready} busy={busy}
            onPress={() => { void submit() }} />
        </Actions>
      </> : actions}
    </Comment>
  )
}
