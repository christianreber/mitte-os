import { StyleSheet, View } from 'react-native'

import { setDraft } from '@/data/drafts'
import { save, useWorkspace } from '@/data/workspace'
import { correctReply, restricted } from '@/domain/discussion-workflow'
import { plainText } from '@/domain/markdown'
import type { Reply } from '@/domain/types'
import { geist, morning } from '@/theme/morning'
import { radius, spacing } from '@/theme/tokens'

import { Actions, Button } from './button'
import { PollCard } from './poll'
import { RevisableComment } from './revisable-comment'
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
  const editable = profile.name === entry.person && !closed
  if (restricted(id, profile, number)) return <T muted>Dieser Beitrag wird geprüft.</T>
  return (
    <RevisableComment
      comment={entry} noun="Antwort" draftKey={draftKey + '/edit/' + number} quote={quoted && <Quote original={quoted} />}
      editable={editable} removable={editable || profile.verwaltung} report={{ section: 'fragen', id, index: number }}
      revise={(original, text) => save('fragen', id, current => correctReply(current, profile, number - 1, original, text))}
      actions={<Actions>
        <Votes discussion={id} number={number} item={entry} closed={closed} />
        {!closed && <Button variant="plain" label="Antworten" icon="reply" accessibilityLabel={entry.person + ' antworten'}
          onPress={() => setDraft(draftKey, { replyTo: String(number) })} />}
      </Actions>}
    >
      {entry.umfrage && <PollCard poll={entry.umfrage} path={`fragen/${id}/${number}`} closed={closed} />}
    </RevisableComment>
  )
}
const styles = StyleSheet.create({
  quote: {
    borderLeftWidth: 2, borderLeftColor: morning.accent, paddingVertical: 6, paddingHorizontal: spacing.sm,
    borderTopRightRadius: radius.sm, borderBottomRightRadius: radius.sm, backgroundColor: morning.sidebar
  },
  quoteName: { ...geist(525), color: morning.text }
})
