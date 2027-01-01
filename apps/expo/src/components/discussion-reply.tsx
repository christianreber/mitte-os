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
import { Field } from './form'
import { showError } from './notice'
import { PollCard } from './poll'
import { ReportButton } from './report-button'
import { T } from './text'
import { Votes } from './votes'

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
  const own = profile.name === entry.person && !closed
  if (restricted(id, profile, number)) return <T muted>Dieser Beitrag wird geprüft.</T>
  async function submit() {
    if (busy) return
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
      {own && <Button variant="plain" label="Bearbeiten" onPress={() => { set(draft); setDialog('edit') }} />}
      {(own || profile.verwaltung) && <Button variant="plain" label="Löschen" onPress={() => { set(draft); setDialog('delete') }} />}
      <ReportButton section="fragen" id={id} index={number} author={entry.person} />
    </View>
  )
  return (
    <Comment comment={entry} quote={quoted && <Quote original={quoted} />}>
      {entry.umfrage && <PollCard poll={entry.umfrage} path={`fragen/${id}/${number}`} closed={closed} />}
      {dialog ? <>
        {dialog === 'edit' ? <Field label="Antwort bearbeiten" value={draft.text} editable={!busy} multiline maxLength={100000}
          onChangeText={text => set({ ...draft, text })} /> : <T>Diese Antwort mit allen Anhängen für alle Mitglieder löschen?</T>}
        {!busy && draft.original.inhalt !== entry.inhalt && <T role="alert" color={colors.warning}>Die Antwort wurde inzwischen bearbeitet.</T>}
        <View style={styles.line}>
          <Button label="Abbrechen" variant="plain" disabled={busy} onPress={() => { clear(); setDialog(undefined) }} />
          <Button label={dialog === 'edit' ? 'Änderungen speichern' : 'Für alle löschen'}
            disabled={draft.original.inhalt !== entry.inhalt || (dialog === 'edit' && (!own || !draft.text.trim()))}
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
