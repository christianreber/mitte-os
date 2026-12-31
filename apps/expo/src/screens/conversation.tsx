import * as Clipboard from 'expo-clipboard'
import { router, useIsFocused } from 'expo-router'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { AppState, StyleSheet, View } from 'react-native'

import { BotBadge } from '@/components/bot-badge'
import { BotStatus, TransferNotice } from '@/components/bot-status'
import { IconButton } from '@/components/button'
import { ChatFrame } from '@/components/chat/chat-frame'
import { ChatStatus } from '@/components/chat/chat-status'
import { MessageList } from '@/components/chat/message-list'
import { MessagesLayout } from '@/components/chat/messages-layout'
import type { ChatHandlers, ChatMessage } from '@/components/chat/types'
import { Composer } from '@/components/composer'
import type { ComposerHandle } from '@/components/composer'
import { tapFeedback } from '@/components/haptics'
import { showError, showNotice } from '@/components/notice'
import { T } from '@/components/text'
import { markConversationRead, sendMessage } from '@/data/actions'
import { toUploads, withAttachments } from '@/data/attachments'
import { useChatLive, useTypingReport } from '@/data/chat'
import { getDraft, setDraft, useDraft } from '@/data/drafts'
import { useBots } from '@/data/use-bots'
import { useConversations } from '@/data/use-conversations'
import { useOnline } from '@/data/use-online'
import { discard, retry, synchronize, useWorkspace } from '@/data/workspace'
import { countPeople, sessionsOfCircle, transferNotice } from '@/domain/bots'
import { chatNotice, deliveryOf, groupMessages } from '@/domain/chat'
import { findConversation, groupName } from '@/domain/conversations'
import type { Conversation } from '@/domain/conversations'
import { plainText, readableText } from '@/domain/markdown'
import { linkMentions } from '@/domain/mentions'
import { colors, isWeb, spacing } from '@/theme/tokens'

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
  const draftKey = `messages/${room.members.join('\n')}`
  const draft = useDraft(draftKey)
  const group = room.members.length > 1
  const online = useOnline()
  const composer = useRef<ComposerHandle>(null)
  const features = { replies: !!profile.chat, reactions: !!profile.chat, reports: !!profile.sperren }
  // The line stays where it was when the conversation was opened, until the person answers.
  const [unreadFrom, setUnreadFrom] = useState<string | undefined>(room.unread[0]?.id)
  const anchor = room.messages.find(message => !pending.has(`nachrichten/${message.id}`))?.id
  const { connection, typing: typingAccounts, reactionsOf, react, reconnect } = useChatLive(anchor, profile.id, focused && online && !!profile.chat)
  const typing = useTypingReport(anchor, profile.id, !!profile.chat)
  const byId = new Map(room.messages.map(message => [message.id, message]))
  const isHidden = (id: string) => !!profile.sperren?.includes(`nachrichten/${id}/0`)
  const active = data.konten.filter(member => member.status === 'aktiv' && member.konto)
  const { bots, ready, sessions, isBot } = useBots()
  // Bots only work in groups, so a direct conversation does not suggest them.
  const mentions = {
    members: active.filter(member => member.konto !== profile.id && (group || !member.bot))
      .map(member => ({ account: member.konto!, name: member.name, bot: !!member.bot })), present: room.members
  }
  const notice = chatNotice({ online, connection, inactive: room.members.filter(name => !active.some(member => member.name === name)) })

  const circle = [profile.id, ...active.filter(member => room.members.includes(member.name)).map(member => member.konto)]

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
    const { antwortAuf: replyTo } = row.message
    const original = replyTo ? byId.get(replyTo) : undefined
    return {
      ...row, own, hidden: isHidden(row.message.id), delivery: own ? deliveryOf(row.message, overlay?.state) : undefined, error: overlay?.error,
      reactions: reactionsOf(row.message.id),
      quoted: original ? { message: original, hidden: isHidden(original.id) } : replyTo ? null : undefined
    }
  })
  const typingNames = typingAccounts.filter(id => id !== profile.id)
    .map(id => data.konten.find(member => member.konto === id)?.name).filter(name => name !== undefined)

  function send() {
    const { text, images, replyTo, mentions: picked = [] } = getDraft(draftKey)
    // Text leaves the field at once. If sending fails, the message stays in the history with a retry button.
    void sendMessage(room.members, group, withAttachments(linkMentions(text, picked), images), toUploads(images), replyTo)
    setDraft(draftKey, { text: '', images: [], replyTo: undefined, mentions: undefined })
    setUnreadFrom(undefined)
    typing.stop()
    tapFeedback()
  }
  const handlers: ChatHandlers = {
    onReply: message => {
      setDraft(draftKey, { replyTo: message.id })
      // The sheet of the phone gives the focus back only after it has closed.
      if (isWeb) composer.current?.focus()
      else setTimeout(() => composer.current?.focus(), 400)
    },
    onReact: (message, emoji, active) => {
      tapFeedback()
      void react(message.id, emoji, active).then(error => { if (error) showError(error) })
    },
    onRetry: message => { void retry('nachrichten', message.id) },
    onDiscard: message => discard('nachrichten', message.id),
    onCopy: message => { void Clipboard.setStringAsync(readableText(message.inhalt)).then(() => showNotice('Text kopiert.')) }
  }
  const cancelReply = () => setDraft(draftKey, { replyTo: undefined })
  const target = draft.replyTo ? byId.get(draft.replyTo) : undefined
  return (
    <ChatFrame
      title={room.name} subtitle={group ? countPeople(room.members, isBot) : undefined} onBack={() => router.replace('/messages')}
      list={<MessageList rows={rows} name={room.name} group={group} features={features} typing={typingNames} account={profile.id} {...handlers} />}
      composer={(
        <>
          <ChatStatus notice={notice} onAction={() => { reconnect(); void synchronize(true) }} />
          <BotStatus sessions={group ? sessionsOfCircle(sessions, circle) : []} kind="Nachrichten" />
          <TransferNotice text={transferNotice({ text: draft.text, bots, ready, place: { kind: 'chat', members: room.members } })} />
          <Composer
            ref={composer} disabled={notice?.locked} onEscape={cancelReply}
            mentions={mentions}
            draftKey={draftKey} placeholder={`Nachricht an ${group ? 'die Gruppe' : room.name}`} sendLabel="Nachricht senden" onSend={send} onTyped={typing.typed}
            above={target && (
              <View style={styles.target}>
                <View style={styles.quote}>
                  <View style={styles.named}>
                    <T variant="small" style={styles.name}>Antwort an {target.von === profile.name ? 'dich' : target.von}</T>
                    {isBot(target.von) && <BotBadge />}
                  </View>
                  <T variant="small" muted numberOfLines={1}>{plainText(target.inhalt) || 'Nachricht ansehen'}</T>
                </View>
                <IconButton label="Antwort abbrechen" icon="close" onPress={cancelReply} />
              </View>
            )}
          />
        </>
      )}
    />
  )
}
const styles = StyleSheet.create({
  target: { flexDirection: 'row', alignItems: 'center', padding: spacing.sm },
  quote: { flex: 1, minWidth: 0, borderLeftWidth: 3, borderLeftColor: colors.accent, paddingLeft: spacing.sm },
  named: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { fontWeight: '600' }
})
