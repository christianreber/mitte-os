import { useEffect, useState, type ReactNode } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import { ConversationAvatar } from '@/components/conversation-row'
import { HomeActions } from '@/components/home-actions'
import { MorningIcon } from '@/components/morning-icon'
import { MenuButton } from '@/components/navigation-layout'
import { showError } from '@/components/notice'
import { useOnline } from '@/data/presence'
import { startCall } from '@/data/start-call'
import { useSelection } from '@/data/workspace'
import { geist, morning, useMorning } from '@/theme/morning'

import type { ChatFrameProps } from './types'

function CallButton({ name }: { name: string }) {
  const { target } = useMorning()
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
      <View style={styles.circle}><MorningIcon name="phone" size={16} /></View>
    </Pressable>
  )
}

function ChatHeader({ onBack, children }: { onBack: () => void; children: ReactNode }) {
  const { phone, target, header } = useMorning()
  return (
    <View style={[styles.head, { minHeight: header + 14, paddingHorizontal: phone ? 4 : 16 }]}>
      {phone && <>
        <MenuButton />
        <Pressable accessibilityRole="button" accessibilityLabel="Zurück" onPress={onBack}
          style={[styles.button, { width: target, height: target }]}>
          <View style={[styles.circle, styles.back]}><MorningIcon name="next" size={16} /></View>
        </Pressable>
      </>}
      {children}
      {!phone && <HomeActions />}
    </View>
  )
}

export function ChatFrame({ title, members, subtitle, onBack, list, composer }: ChatFrameProps) {
  const { compact, phone, type, contentWidth } = useMorning()
  useEffect(() => { document.title = title + ' · MITTE OS' }, [title])
  return (
    <View style={styles.frame}>
      <ChatHeader onBack={onBack}>
        {members.length > 0 && <ConversationAvatar members={members} size={phone ? 30 : compact ? 34 : 38} />}
        <View style={styles.names}>
          {(members.length > 0 || phone) && <Text role="heading" aria-level={2} style={[styles.name, { fontSize: type.body }]} numberOfLines={1}>
            {members.length ? title : 'Nachrichten'}
          </Text>}
          {!!subtitle && <Text style={[styles.meta, { fontSize: type.meta }]} numberOfLines={1}>{subtitle}</Text>}
        </View>
        {members.length === 1 && <CallButton name={members[0]!} />}
      </ChatHeader>
      {list}
      <View style={[styles.composer, { maxWidth: contentWidth, paddingHorizontal: phone ? 10 : 24 }]}>{composer}</View>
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
