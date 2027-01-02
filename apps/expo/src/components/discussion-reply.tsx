import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { setDraft, useFormDraft } from '@/data/drafts'
import { save, useWorkspace } from '@/data/workspace'
import { correctReply, restricted } from '@/domain/discussion-workflow'
import { plainText } from '@/domain/markdown'
import type { Reply } from '@/domain/types'
import { geist, morning } from '@/theme/morning'
import { colors, radius, spacing } from '@/theme/tokens'

import { Button } from './button'
import { Comment } from './comment'
import { showError } from './notice'
import { PollCard } from './poll'
import { T } from './text'
import { Votes } from './votes'
import { WritingField } from './writing-field'

export function Quote({ original }: { original?: Reply }) {
  if (!original) return null
  return (
    <View style={styles.quote}>
      <T variant="small" style={styles.quoteName}>{original.person}</T>
      <T variant="small" muted numberOfLines={2}>
        {original.geloescht ? 'Dieser Kommentar wurde gelöscht.' : plainText(original.inhalt) || 'Beitrag ansehen'}
      </T>
    </View>
  )
}

type Props = { id: string; number: number; entry: Reply; quoted?: Reply; draftKey: string; closed: boolean }

export function DiscussionReply({ id, number, entry, quoted, draftKey, closed }: Props) {
  const { profile } = useWorkspace()
  const [dialog, setDialog] = useState<'edit' | 'delete'>()
  const [busy, setBusy] = useState(false)
  const [draft, set, clear] = useFormDraft(draftKey + '/edit/' + number, { original: entry, text: entry.inhalt })
  const canEdit = profile.name === entry.person && !closed
  const canDelete = canEdit || profile.verwaltung
  const changed = draft.original.inhalt !== entry.inhalt
  const canSubmit = !changed && (dialog === 'delete' ? canDelete : canEdit && !!draft.text.trim())
  if (restricted(id, profile, number)) return <T muted>Dieser Beitrag wird geprüft.</T>
  async function submit() {
    if (busy || !canSubmit) return
    setBusy(true)
    const result = await save('fragen', id, current => correctReply(current, profile, number - 1, draft.original, dialog === 'delete' ? null : draft.text))
    setBusy(false)
    if (!result.ok) return showError(result.message)
    setDialog(undefined)
    clear()
  }
  const actions = (
    <View style={styles.line}>
      <Votes discussion={id} number={number} item={entry} closed={closed} />
      {!closed && <Button variant="plain" label="Antworten" icon="reply" accessibilityLabel={entry.person + ' antworten'}
        onPress={() => setDraft(draftKey, { replyTo: String(number) })} />}
    </View>
  )
  return (
    <Comment comment={entry} quote={quoted && <Quote original={quoted} />}
      reply={{
        onEdit: !dialog && canEdit ? () => { set(draft); setDialog('edit') } : undefined,
        onDelete: !dialog && canDelete ? () => { set(draft); setDialog('delete') } : undefined
      }}
      report={dialog ? undefined : { section: 'fragen', id, index: number }}>
      {entry.umfrage && <PollCard poll={entry.umfrage} path={`fragen/${id}/${number}`} closed={closed} />}
      {dialog ? <>
        {dialog === 'edit' ? <WritingField label="Antwort bearbeiten" value={draft.text} disabled={busy}
          change={text => set({ ...draft, text })} /> : <T>Diese Antwort mit allen Anhängen für alle Mitglieder löschen?</T>}
        {!busy && changed && <T role="alert" color={colors.warning}>Die Antwort wurde inzwischen bearbeitet.</T>}
        <View style={styles.line}>
          <Button label="Abbrechen" variant="plain" disabled={busy} onPress={() => { clear(); setDialog(undefined) }} />
          <Button label={dialog === 'edit' ? 'Änderungen speichern' : 'Für alle löschen'}
            disabled={!canSubmit}
            busy={busy} onPress={() => { void submit() }} />
        </View>
      </> : actions}
    </Comment>
  )
}
const styles = StyleSheet.create({
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  quote: {
    borderLeftWidth: 2, borderLeftColor: morning.accent, paddingVertical: 6, paddingHorizontal: spacing.sm,
    borderTopRightRadius: radius.sm, borderBottomRightRadius: radius.sm, backgroundColor: morning.sidebar
  },
  quoteName: { ...geist(525), color: morning.text }
})
