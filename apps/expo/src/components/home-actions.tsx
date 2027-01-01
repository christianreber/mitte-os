import { Link, type Href } from 'expo-router'
import { useId, useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

import { useOnline } from '@/data/presence'
import { startCall } from '@/data/start-call'
import { useMembers, useSelection } from '@/data/workspace'
import { directSlug } from '@/domain/conversations'
import { inbox } from '@/domain/discovery'
import { georgia, geist, morning, useMorning } from '@/theme/morning'
import { desktopLayout, isWeb } from '@/theme/tokens'

import { Avatar } from './avatar'
import { MorningIcon } from './morning-icon'

import { PanelClose, usePanels } from './morning-panel'

function useOnlineMembers() {
  const account = useSelection(({ profile }) => profile.id)
  const members = useMembers()
  const online = useOnline()
  return useMemo(() => {
    const ids = new Set(online)
    return members.filter(person => person.status === 'aktiv' && ids.has(person.konto))
      .sort((a, b) => Number(b.konto === account) - Number(a.konto === account) || a.name.localeCompare(b.name, 'de'))
  }, [account, members, online])
}

export function HomeActions() {
  const { phone, compact, target } = useMorning()
  const { active, open, hover } = usePanels()
  const description = useId()
  const alerts = useSelection(({ profile, data }) => inbox(profile, data).length) ?? 0
  const people = useOnlineMembers()
  const size = compact ? desktopLayout.avatar : 26
  const button = [styles.button, { minWidth: target, minHeight: target }]
  const label = people.length + ' online'
  return (
    <View style={styles.actions}>
      {people.length > 0 && (
        <Pressable accessibilityRole="button" accessibilityLabel={label + ' · Mitglieder anzeigen'}
          aria-expanded={active === 'online' || hover.visible} onPointerMove={hover.move} onPointerLeave={hover.leave}
          onPress={() => open('online')} style={[styles.trigger, { minHeight: target, minWidth: target }]}>
          <View style={styles.dot} />
          {phone && !compact ? <Text style={styles.count}>{label}</Text> : (
            <View style={styles.stack}>
              {people.slice(0, 4).map(person => (
                <View key={person.konto} style={styles.frame}><Avatar morning name={person.name} size={size} /></View>
              ))}
              {people.length > 4 && <View style={styles.frame}>
                <Text maxFontSizeMultiplier={1} style={[styles.rest, { minWidth: size, lineHeight: size }]}>+{people.length - 4}</Text>
              </View>}
            </View>
          )}
        </Pressable>
      )}
      <Pressable accessibilityRole="button" accessibilityLabel="Posteingang"
        aria-describedby={description} accessibilityHint={alerts + ' ungelesen'} aria-expanded={active === 'inbox'} style={button} onPress={() => open('inbox')}>
        {isWeb && <Text nativeID={description} style={styles.hidden}>{alerts} ungelesen</Text>}
        <View style={[styles.bell, compact && styles.smallBell]}>
          <MorningIcon name="bell" size={compact ? desktopLayout.navIcon : 18} />
          {alerts > 0 && <Text maxFontSizeMultiplier={1} style={styles.counter}>{alerts > 99 ? '99+' : alerts}</Text>}
        </View>
      </Pressable>
    </View>
  )
}

export function OnlineList({ close, dismiss }: { close: () => void; dismiss: () => void }) {
  const { phone, compact, type, target } = useMorning()
  const people = useOnlineMembers()
  const account = useSelection(({ profile }) => profile.id)
  const canCall = useSelection(({ profile }) => isWeb && (profile.konferenz === 'lokal' || profile.konferenz === 'cloud'))
  const [calling, setCalling] = useState(false)
  const [error, setError] = useState<string>()
  const button = StyleSheet.flatten([styles.button, { width: target, height: target }])
  async function call(recipient: number) {
    if (!account || calling) return
    setCalling(true)
    setError(undefined)
    try {
      setError(await startCall(account, recipient))
    } finally { setCalling(false) }
  }
  return (
    <View style={[styles.content, { paddingVertical: compact ? 6 : 12 }]}>
      <View style={styles.line}>
        <Text accessibilityRole="header" style={[styles.title, { fontSize: phone && !compact ? 24 : 20 }]}>Gerade online</Text>
        <View style={styles.dot} /><Text style={[styles.count, styles.grow]}>{people.length}</Text>
        <PanelClose onPress={dismiss} />
      </View>
      {!!error && <Text role="alert" style={styles.error}>{error}</Text>}
      <ScrollView style={styles.scroll}>
        {!people.length && <Text style={styles.empty}>Gerade ist niemand online.</Text>}
        {people.map(({ konto, name }, index) => (
          <View key={konto} style={[styles.line, index > 0 && styles.entry]}>
            <Link href={('/members/' + konto) as Href} asChild>
              <Pressable style={StyleSheet.flatten([styles.line, styles.grow, { minHeight: compact ? 42 : phone ? 64 : 54 }])}
                accessibilityRole="link" accessibilityLabel={name + (konto === account ? ' (du)' : '')} onPress={close}>
                <Avatar morning name={name} size={compact ? desktopLayout.avatar : phone ? 36 : 32} />
                <Text style={[styles.name, { fontSize: type.body }]}>{name}{konto === account && <Text style={styles.count}> (du)</Text>}</Text>
              </Pressable>
            </Link>
            {konto !== account && <>
              <Link href={('/messages/' + encodeURIComponent(directSlug(name))) as Href} asChild>
                <Pressable accessibilityRole="link" accessibilityLabel={'Nachricht an ' + name} style={button} onPress={close}>
                  <MorningIcon name="messages" color={morning.muted} size={compact ? 16 : 18} />
                </Pressable>
              </Link>
              {canCall && <Pressable accessibilityRole="button" accessibilityLabel={name + ' anrufen'}
                disabled={calling} style={button} onPress={() => call(konto)}>
                <MorningIcon name="phone" color={morning.muted} size={compact ? 16 : 18} />
              </Pressable>}
            </>}
          </View>
        ))}
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  hidden: { display: 'none' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  trigger: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: morning.green },
  count: { ...geist(), fontSize: 13, color: morning.muted },
  stack: { flexDirection: 'row', paddingLeft: 8 },
  frame: { borderWidth: 1.5, borderColor: morning.background, marginLeft: -8, borderRadius: 30 },
  rest: { ...geist(525), backgroundColor: morning.badge, color: morning.muted, fontSize: 11,
    textAlign: 'center', borderRadius: 30, overflow: 'hidden', paddingHorizontal: 3 },
  button: { alignItems: 'center', justifyContent: 'center' },
  bell: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  smallBell: { width: 29, height: 29 },
  counter: { ...geist(615), fontSize: 10, lineHeight: 14, minWidth: 14, textAlign: 'center', color: morning.white,
    position: 'absolute', top: -4, right: -3, backgroundColor: morning.accent, borderRadius: 10, overflow: 'hidden' },
  content: { flexShrink: 1, minHeight: 0, paddingLeft: 16, paddingRight: 10 },
  scroll: { flexGrow: 0, flexShrink: 1, minHeight: 0 },
  empty: { ...geist(), color: morning.muted, paddingVertical: 16 },
  error: { ...geist(), color: morning.accent, fontSize: 13, paddingVertical: 8 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 },
  entry: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: morning.line },
  title: { ...georgia(), color: morning.text, flexShrink: 1 },
  grow: { flex: 1 },
  name: { ...geist('list'), color: morning.text, flex: 1 }
})
