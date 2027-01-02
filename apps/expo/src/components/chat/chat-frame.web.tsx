import { useEffect, useState, type ReactNode } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import { ConversationAvatar } from '@/components/conversation-row'
import { HomeActions } from '@/components/home-actions'
import { MorningIcon } from '@/components/morning-icon'
import { MenuButton } from '@/components/workspace-header'
import { showError } from '@/components/notice'
import { useOnline } from '@/data/presence'
import { startCall } from '@/data/start-call'
import { useSelection } from '@/data/workspace'
import { geist, morning, useMorning } from '@/theme/morning'
import { desktopLayout } from '@/theme/tokens'

import type { ChatFrameProps } from './types'

function CallButton({ name }: { name: string }) {
  const { compact, target } = useMorning()
  const [calling, setCalling] = useState(false)
  const account = useSelection(({ profile }) => profile.id)
  const recipient = useSelection(({ profile, data }) => {
    if (profile.konferenz !== 'lokal' && profile.konferenz !== 'cloud') return
    return data.konten.find(person => person.status === 'aktiv' && person.name === name)?.konto
  })
  const online = useOnline()
  if (!account || !recipient || recipient === account || !online.includes(recipient)) return null
  async function call() {
    if (calling || !account || !recipient) return
    setCalling(true)
    try {
      const error = await startCall(account, recipient)
      if (error) showError(error)
    } finally { setCalling(false) }
  }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={name + ' anrufen'} disabled={calling}
      onPress={call} style={[styles.button, { width: target, height: target }]}>
      <View style={!compact && styles.circle}><MorningIcon name="phone" size={16} /></View>
    </Pressable>
  )
}

function ChatHeader({ onBack, children }: { onBack: () => void; children: ReactNode }) {
  const { compact, phone, split, target, header } = useMorning()
  return (
    <View style={[styles.head, { minHeight: compact ? header : header + 14, paddingHorizontal: phone ? 4 : 16 }]}>
      {!split && <>
        <MenuButton />
        <Pressable accessibilityRole="button" accessibilityLabel="Zurück" onPress={onBack}
          style={[styles.button, { width: target, height: target }]}>
          <View style={[!compact && styles.circle, styles.back]}><MorningIcon name="next" size={16} /></View>
        </Pressable>
      </>}
      {children}
      {(!phone || split) && <HomeActions />}
    </View>
  )
}

export function ChatFrame({ title, members, subtitle, onBack, list, composer }: ChatFrameProps) {
  const { compact, phone, type, contentWidth, split } = useMorning()
  useEffect(() => { document.title = title + ' · MITTE OS' }, [title])
  return (
    <View style={styles.frame}>
      <ChatHeader onBack={onBack}>
        {members.length > 0 && <ConversationAvatar members={members} size={compact ? desktopLayout.avatar : phone ? 30 : 38} />}
        <View style={styles.names}>
          {(members.length > 0 || !split) && <Text role="heading" aria-level={2} numberOfLines={1}
            style={[styles.name, compact && geist(desktopLayout.sectionWeight), { fontSize: type.body }]}>
            {members.length ? title : 'Nachrichten'}
          </Text>}
          {!!subtitle && <Text style={[styles.meta, { fontSize: type.meta }]} numberOfLines={1}>{subtitle}</Text>}
        </View>
        {members.length === 1 && <CallButton name={members[0]!} />}
      </ChatHeader>
      {list}
      <View nativeID={compact ? 'chat-composer' : undefined}
        style={[styles.composer, { maxWidth: contentWidth }, !compact && { paddingHorizontal: phone ? 10 : 24 }]}>{composer}</View>
    </View>
  )
}

const styles = StyleSheet.create({
  frame: { flex: 1, minHeight: 0, backgroundColor: morning.background },
  head: { flexDirection: 'row', alignItems: 'center', gap: 5, borderBottomWidth: 1, borderBottomColor: morning.line },
  button: { alignItems: 'center', justifyContent: 'center' },
  circle: { backgroundColor: morning.card, borderColor: morning.line, borderWidth: 1, borderRadius: 17, padding: 7 },
  back: { transform: [{ rotate: '180deg' }] },
  names: { flex: 1, minWidth: 0, paddingLeft: 3 },
  name: { ...geist(615), color: morning.text },
  meta: { ...geist(), color: morning.muted },
  composer: { width: '100%', marginHorizontal: 'auto', paddingBottom: 16, paddingTop: 4 }
})
