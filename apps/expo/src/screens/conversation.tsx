import * as Clipboard from 'expo-clipboard'
import { router, useIsFocused } from 'expo-router'
import { useEffect, useEffectEvent, useState } from 'react'
import { AppState, StyleSheet, View } from 'react-native'

import { IconButton } from '@/components/button'
import { ChatFrame } from '@/components/chat/chat-frame'
import { MessageList } from '@/components/chat/message-list'
import { MessagesLayout } from '@/components/chat/messages-layout'
import type { ChatHandlers, ChatMessage } from '@/components/chat/types'
import { Composer } from '@/components/composer'
import { tapFeedback } from '@/components/haptics'
import { showError, showNotice } from '@/components/notice'
import { T } from '@/components/text'
import { markConversationRead, sendMessage } from '@/data/actions'
import { toUploads, withAttachments } from '@/data/attachments'
import { useChatLive, useTypingReport } from '@/data/chat'
import { getDraft, setDraft, useDraft, useFormDraft } from '@/data/drafts'
import { useConversations } from '@/data/use-conversations'
import { discard, retry, useWorkspace } from '@/data/workspace'
import { deliveryOf, groupMessages, typingText } from '@/domain/chat'
import { findConversation, groupName } from '@/domain/conversations'
import type { Conversation } from '@/domain/conversations'
import { plainText } from '@/domain/markdown'
import { buildPoll, pollProblem, type PollDraft } from '@/domain/polls'
import type { Message } from '@/domain/types'
import { colors, spacing } from '@/theme/tokens'

import { EventSourcePanel } from './events'
import { MissingScreen } from './missing'

/** A new group has no address yet. Its slug lists the accounts, for example `circle-2-3`. */
function draftGroup(slug: string, names: (account: number) => string | undefined): Conversation | undefined {
  if (!/^circle-\d+(-\d+)+$/.test(slug)) return
  const members = slug.split('-').slice(1).map(account => names(Number(account)))
  if (members.some(name => !name)) return
  const sorted = (members as string[]).sort()
  return { slug, name: groupName(sorted), members: sorted, received: 0, messages: [], unread: [] }
}

export function ConversationScreen({ slug }: { slug: string }) {
  const { data } = useWorkspace()
  const rooms = useConversations()
  const planned = draftGroup(slug, account => data.konten.find(member => member.konto === account && member.status === 'aktiv')?.name)
  const room = planned
    ? rooms.find(entry => entry.members.length > 1 && entry.members.join('\n') === planned.members.join('\n')) ?? planned
    : findConversation(rooms, slug)
  if (!room) return <MissingScreen text="Dieses Gespräch gibt es nicht mehr oder du gehörst nicht dazu." />
  return <MessagesLayout slug={room.slug}><OpenConversation key={room.members.join('\n')} room={room} /></MessagesLayout>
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
      title={room.name} subtitle={group ? `${room.members.length + 1} Personen` : undefined} onBack={() => router.replace('/messages')}
      list={<MessageList rows={rows} group={group} features={features} typing={typingText(typingNames)} account={profile.id} {...handlers} />}
      composer={<MessageComposer room={room} draftKey={draftKey} anchor={anchor} byId={byId} />}
    />
  )
}

// Only the composer listens to keystrokes, so editing a draft never rebuilds the history.
function MessageComposer({ room, draftKey, anchor, byId }: {
  room: Conversation; draftKey: string; anchor?: string; byId: Map<string, Message>
}) {
  const { profile } = useWorkspace()
  const group = room.members.length > 1
  const draft = useDraft(draftKey)
  const [poll, setPoll, clearPoll] = useFormDraft<PollDraft | undefined>(draftKey + '/poll', undefined)
  const [events, setEvents] = useState(false)
  const typing = useTypingReport(anchor, profile.id, !!profile.chat)
  const target = draft.replyTo ? byId.get(draft.replyTo) : undefined

  function send() {
    const { text, images, replyTo } = getDraft(draftKey)
    const issue = pollProblem(poll)
    if (issue) return showError(issue)
    const content = withAttachments(text, images) || poll?.title?.trim()
    if (!content) return
    // Text leaves the field at once. If sending fails, the message stays in the history with a retry button.
    void sendMessage(room.members, group, content, toUploads(images), replyTo, poll && buildPoll(poll))
    clearPoll()
    setDraft(draftKey, { text: '', images: [], replyTo: undefined })
    typing.stop()
    tapFeedback()
  }
  return (
    <Composer
      draftKey={draftKey} placeholder={`Nachricht an ${group ? 'die Gruppe' : room.name}`} sendLabel="Nachricht senden" onSend={send} onTyped={typing.typed}
      poll={{ value: poll, onChange: setPoll, optionalText: true, recipient: room.members.join(', ') }}
      extraAction={!!profile.konferenz && !!anchor && !target &&
        <IconButton label="Termine im Gespräch" icon="calendar" selected={events} onPress={() => setEvents(open => !open)} />}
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
  )
}
const styles = StyleSheet.create({
  target: { flexDirection: 'row', alignItems: 'center', padding: spacing.sm },
  quote: { flex: 1, minWidth: 0, borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: spacing.sm },
  name: { fontWeight: '600' }
})
