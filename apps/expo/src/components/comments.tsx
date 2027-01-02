import { useLocalSearchParams } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import { useComment, useSentComment } from '@/data/use-comment'
import { save, useWorkspace } from '@/data/workspace'
import { buildPoll } from '@/domain/polls'
import { addComment, reviseComment } from '@/domain/submissions'
import type { Document, Feedback, Task } from '@/domain/types'
import { morning } from '@/theme/morning'
import { spacing } from '@/theme/tokens'

import { Anchor } from './anchor'
import { Composer } from './composer'
import { ComposerDock } from './composer-dock'
import { PollCard } from './poll'
import { RevisableComment } from './revisable-comment'
import { T } from './text'

type Props = { section: 'aufgaben' | 'dokumente' | 'feedback'; entry: Task | Document | Feedback }

// Draft recovery recognizes exactly these keys.
const draftKey = (account: number, { section, entry }: Props) =>
  section === 'aufgaben' ? `task/${account}/${entry.id}` : `${account}/${section}/${entry.id}/comments`

/** Comments follow the content on the same page. A linked section or comment scrolls into view. */
export function Comments({ linked, ...props }: Props & { linked?: boolean }) {
  const { profile } = useWorkspace()
  const number = Number(useLocalSearchParams().comment)
  const { section, entry } = props
  const comments = entry.kommentare ?? []
  const count = comments.filter(comment => !comment.geloescht).length
  const sent = useSentComment(draftKey(profile.id, props), comments.length)
  return (
    <View>
      <Anchor active={!!linked && !number} highlight={false}>
        <T variant="heading" role="heading" aria-level={2} style={styles.heading}>
          {count ? `Kommentare (${count})` : 'Kommentare'}
        </T>
      </Anchor>
      {comments.map((comment, index) => {
        const path = `${section}/${entry.id}/${index + 1}`
        const own = profile.name === comment.person
        return (
          <Anchor key={index} active={number === index + 1} sent={sent === index}>
            {profile.sperren?.includes(path) ? <T muted>Kommentar in Prüfung.</T> : (
              <RevisableComment comment={comment} noun="Kommentar" draftKey={`${draftKey(profile.id, props)}/edit/${index + 1}`}
                editable={own} removable={own || profile.verwaltung} report={{ section, id: entry.id, index: index + 1 }}
                revise={(original, text) => save(section, entry.id, latest => reviseComment(latest, index, original, profile, text))}>
                {comment.umfrage && <PollCard poll={comment.umfrage} path={path} closed={false} />}
              </RevisableComment>
            )}
          </Anchor>
        )
      })}
    </View>
  )
}

const sources = { aufgaben: 'aufgabe', dokumente: 'wissen' } as const

/** Belongs in the footer of the page. */
export function CommentComposer(props: Props) {
  const { profile } = useWorkspace()
  const { section, entry } = props
  const key = draftKey(profile.id, props)
  const { busy, send, poll, setPoll } = useComment(key, entry.kommentare?.length ?? 0, ({ content, now, images, poll, offset }) => {
    const comment = { person: profile.name, zeit: now, inhalt: content, ...(poll && { umfrage: buildPoll(poll) }) }
    return save(section, entry.id, latest => addComment(latest, comment, offset), { images })
  })
  return (
    <ComposerDock>
      <Composer draftKey={key} placeholder="Kommentar schreiben" sendLabel="Kommentar senden" busy={busy} onSend={send}
        source={section === 'feedback' ? undefined : { art: sources[section], id: entry.id }}
        poll={section === 'aufgaben' ? { value: poll, onChange: setPoll } : undefined} />
    </ComposerDock>
  )
}

const styles = StyleSheet.create({
  heading: { marginTop: spacing.sm, paddingTop: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: morning.line }
})
