import * as Clipboard from 'expo-clipboard'
import { router, useIsFocused } from 'expo-router'
import { useEffect, useEffectEvent, useState } from 'react'
import { AppState, StyleSheet, View } from 'react-native'

import { IconButton } from '@/components/button'
import { ChatFrame } from '@/components/chat/chat-frame'
import { MessageList } from '@/components/chat/message-list'
import type { ChatHandlers, ChatMessage } from '@/components/chat/types'
import { Composer } from '@/components/composer'
import { tapFeedback } from '@/components/haptics'
import { showError, showNotice } from '@/components/notice'
import { T } from '@/components/text'
import { markConversationRead, sendMessage } from '@/data/actions'
import { toUploads, withAttachments } from '@/data/attachments'
import { useChatLive, useTypingReport } from '@/data/chat'
import { getDraft, setDraft, useDraft } from '@/data/drafts'
import { useConversations } from '@/data/use-conversations'
import { discard, retry, useWorkspace } from '@/data/workspace'
import { deliveryOf, groupMessages, typingText } from '@/domain/chat'
import { resolveConversation } from '@/domain/conversations'
import type { Conversation } from '@/domain/conversations'
import { plainText } from '@/domain/markdown'
import { buildPoll, pollProblem, type PollDraft } from '@/domain/polls'
import type { Message } from '@/domain/types'
import { geist, morning } from '@/theme/morning'
import { colors, spacing } from '@/theme/tokens'

import { EventSourcePanel } from './events'
import { MissingScreen } from './missing'

export function ConversationScreen({ slug }: { slug: string }) {
  const { data } = useWorkspace()
  const rooms = useConversations()
  const room = resolveConversation(rooms, slug, data.konten)
  if (!room) return <MissingScreen text="Dieses Gespräch gibt es nicht mehr oder du gehörst nicht dazu." />
  return <OpenConversation key={room.members.join('\n')} room={room} />
}

function OpenConversation({ room }: { room: Conversation }) {
  const { data, profile, pending } = useWorkspace()
  const focused = useIsFocused()
  const draftKey = `messages/${profile.id}/${room.members.join('\n')}`
  const group = room.members.length > 1
  const features = { replies: !!profile.chat, reactions: !!profile.chat }
  // The line stays where it was when the conversation was opened.
  const [unreadFrom] = useState(room.unread[0]?.id)
  const anchor = room.messages.find(message => !pending.has(`nachrichten/${message.id}`))?.id
  const { live, react } = useChatLive(anchor, profile.id, focused && !!profile.chat)
  const byId = new Map(room.messages.map(message => [message.id, message]))

  const markRead = useEffectEvent(() => {
    if (focused && AppState.currentState === 'active') void markConversationRead(room)
  })
  const unread = room.unread.length
  useEffect(() => {
    if (!unread) return
    markRead()
    const subscription = AppState.addEventListener('change', markRead)
    return () => subscription.remove()
  }, [unread, focused])

  const rows: ChatMessage[] = groupMessages(room.messages, unreadFrom).map(row => {
    const own = row.message.von === profile.name
    const overlay = pending.get(`nachrichten/${row.message.id}`)
    return {
      ...row, own, delivery: own ? deliveryOf(row.message, overlay?.state) : undefined, error: overlay?.error,
      reactions: live?.reaktionen[row.message.id] ?? [], quoted: row.message.antwortAuf ? byId.get(row.message.antwortAuf) : undefined
    }
  })
  const typingNames = (live?.schreiben ?? []).filter(id => id !== profile.id)
    .map(id => data.konten.find(member => member.konto === id)?.name.split(' ')[0]).filter(name => name !== undefined)

  const handlers: ChatHandlers = {
    onReply: message => setDraft(draftKey, { replyTo: message.id }),
    onReact: (message, emoji, active) => {
      tapFeedback()
      void react(message.id, emoji, active).then(ok => { if (!ok) showError('Die Reaktion konnte nicht gespeichert werden.') })
    },
    onRetry: message => { void retry('nachrichten', message.id) },
    onDiscard: message => discard('nachrichten', message.id),
    onCopy: message => { void Clipboard.setStringAsync(message.inhalt).then(() => showNotice('Text kopiert.')) }
  }
  return (
    <ChatFrame
      title={room.name} members={room.members} subtitle={group ? `${room.members.length + 1} Personen` : undefined} onBack={() => router.replace('/messages')}
      list={<MessageList rows={rows} group={group} features={features} typing={typingText(typingNames)} account={profile.id} {...handlers} />}
      composer={<MessageComposer members={room.members} name={room.name} draftKey={draftKey} anchor={anchor} byId={byId} />}
    />
  )
}

// Only the composer listens to keystrokes, so editing a draft never rebuilds the history.
export function MessageComposer({ members, name, draftKey, anchor, byId, beforeSend, afterSend }: {
  members: string[]; name?: string; draftKey: string; anchor?: string; byId?: Map<string, Message>
  /** Return false to keep the draft, for example while nobody is selected. */
  beforeSend?: () => boolean; afterSend?: () => void
}) {
  const { profile } = useWorkspace()
  const group = members.length > 1
  const draft = useDraft(draftKey)
  const { poll } = draft
  const setPoll = (value?: PollDraft) => setDraft(draftKey, { poll: value })
  const [events, setEvents] = useState(false)
  const typing = useTypingReport(anchor, profile.id, !!profile.chat)
  const target = draft.replyTo ? byId?.get(draft.replyTo) : undefined
  const delivery = profile.produktiverVersand
    ? 'Die Beteiligten können eine E-Mail mit Textvorschau erhalten.'
    : 'Es wird keine E-Mail verschickt.'

  function send() {
    const { text, images, replyTo } = getDraft(draftKey)
    const issue = pollProblem(poll)
    if (issue) return showError(issue)
    const content = withAttachments(text, images) || poll?.title?.trim()
    if (!content || beforeSend?.() === false) return
    // Text leaves the field at once. If sending fails, the message stays in the history with a retry button.
    void sendMessage(members, group, content, toUploads(images), replyTo, poll && buildPoll(poll))
    setDraft(draftKey, { text: '', images: [], replyTo: undefined, poll: undefined })
    typing.stop()
    afterSend?.()
    tapFeedback()
  }
  return (
    <>
      <Composer
        draftKey={draftKey} placeholder={members.length ? `Nachricht an ${group ? 'die Gruppe' : name}` : 'Nachricht schreiben'} shortPlaceholder="Nachricht" sendLabel="Nachricht senden" onSend={send} onTyped={typing.typed}
        poll={{ value: poll, onChange: setPoll, optionalText: true, recipient: members.join(', ') }}
        source={anchor && !target ? { art: 'chat', id: anchor } : undefined}
        meetings={{ visible: events, toggle: () => setEvents(open => !open) }}
        above={target ? (
          <View style={styles.target}>
            <View style={styles.quote}>
              <T variant="small" style={styles.name}>Antwort an {target.von}</T>
              <T variant="small" muted numberOfLines={1}>{plainText(target.inhalt)}</T>
            </View>
            <IconButton label="Antwort abbrechen" icon="close" onPress={() => setDraft(draftKey, { replyTo: undefined })} />
          </View>
        ) : events && anchor && <EventSourcePanel source={{ art: 'chat', id: anchor }} />}
      />
      <T variant="small" muted style={styles.privacy}>{delivery} Bitte keine vertraulichen Inhalte senden.</T>
    </>
  )
}
const styles = StyleSheet.create({
  privacy: { marginTop: 6, marginHorizontal: 8, textAlign: 'center', fontSize: 12, lineHeight: 16 },
  target: { flexDirection: 'row', alignItems: 'center', backgroundColor: morning.sidebar, borderRadius: 10, paddingLeft: spacing.md, paddingVertical: 5, margin: 3 },
  quote: { flex: 1, minWidth: 0, borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: spacing.sm },
  name: { ...geist(615), color: morning.accent }
})
