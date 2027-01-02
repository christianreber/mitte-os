import { Link, type Href } from 'expo-router'
import { useId, useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

import { useOnline } from '@/data/presence'
import { useMembers, useSelection } from '@/data/workspace'
import { directSlug } from '@/domain/conversations'
import { inbox } from '@/domain/discovery'
import { geist, morning, useMorning } from '@/theme/morning'
import { desktopLayout, isWeb } from '@/theme/tokens'

import { Avatar } from './avatar'
import { CallButton } from './call-button'
import { Icon } from './icon'
import { MorningIcon } from './morning-icon'
import { usePanels } from './morning-panel'
import { StagingMark } from './staging-mark'

function useOnlineMembers() {
  const members = useMembers()
  const online = useOnline()
  return useMemo(() => {
    const ids = new Set(online)
    return members.filter(person => person.status === 'aktiv' && ids.has(person.konto))
  }, [members, online])
}

export function HomeActions() {
  const { compact, target } = useMorning()
  const { active, open, hover } = usePanels()
  const description = useId()
  const alerts = useSelection(({ profile, data }) => inbox(profile, data).length) ?? 0
  const people = useOnlineMembers()
  const button = [styles.button, { minWidth: target, minHeight: target }]
  const label = people.length + ' online'
  return (
    <View style={styles.actions}>
      <StagingMark />
      {people.length > 0 && (
        <Pressable accessibilityRole="button" accessibilityLabel={label + ' · Mitglieder anzeigen'}
          aria-expanded={active === 'online' || hover.visible} onPointerMove={hover.move} onPointerLeave={hover.leave}
          onPress={() => open('online')} style={[styles.trigger, { minHeight: target, minWidth: target }]}>
          <View style={styles.dot} />
          <Text style={styles.count} numberOfLines={1}>{label}</Text>
        </Pressable>
      )}
      <Pressable accessibilityRole="button" accessibilityLabel="Posteingang"
        aria-describedby={description} accessibilityHint={alerts + ' ungelesen'} aria-expanded={active === 'inbox'} style={button} onPress={() => open('inbox')}>
        {isWeb && <Text nativeID={description} style={styles.hidden}>{alerts} ungelesen</Text>}
        <View style={[styles.bell, compact && styles.smallBell]}>
          <MorningIcon name="bell" color={morning.muted} size={compact ? desktopLayout.navIcon : 18} />
          {alerts > 0 && <Text maxFontSizeMultiplier={1} style={styles.counter}>{alerts > 99 ? '99+' : alerts}</Text>}
        </View>
      </Pressable>
    </View>
  )
}

export function OnlineList({ close }: { close: () => void }) {
  const { compact, type, target } = useMorning()
  const people = useOnlineMembers()
  const account = useSelection(({ profile }) => profile.id)
  const [error, setError] = useState<string>()
  const ordered = useMemo(() => [...people].sort((a, b) =>
    Number(a.konto === account) - Number(b.konto === account) || a.name.localeCompare(b.name, 'de')
  ), [account, people])
  const button = StyleSheet.flatten([styles.button, { width: target, height: target }])
  return (
    <View style={[styles.content, { paddingVertical: compact ? 8 : 10 }]}>
      {!!error && <Text role="alert" style={styles.error}>{error}</Text>}
      <ScrollView style={styles.scroll}>
        {!people.length && <Text style={styles.empty}>Gerade ist niemand online.</Text>}
        {ordered.map(({ konto, name }) => (
          <View key={konto} style={styles.row}>
            <Link href={('/members/' + konto) as Href} asChild>
              <Pressable style={StyleSheet.flatten([styles.member, { minHeight: compact ? 42 : 52 }])}
                accessibilityRole="link" accessibilityLabel={name + (konto === account ? ' (du)' : '')} onPress={close}>
                <Avatar morning name={name} size={compact ? 30 : 34} />
                <Text numberOfLines={2} style={[styles.name, { fontSize: type.body }]}>{name}{konto === account && <Text style={styles.self}> (du)</Text>}</Text>
              </Pressable>
            </Link>
            {konto !== account && <>
              <Link href={('/messages/' + encodeURIComponent(directSlug(name))) as Href} asChild>
                <Pressable accessibilityRole="link" accessibilityLabel={'Nachricht an ' + name} style={button} onPress={close}>
                  <Icon name="chat" color={morning.muted} size={compact ? 18 : 20} />
                </Pressable>
              </Link>
              <CallButton name={name} recipient={konto} onError={setError} />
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
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: morning.green },
  count: { ...geist(), fontSize: 13.5, color: morning.muted },
  button: { alignItems: 'center', justifyContent: 'center' },
  bell: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  smallBell: { width: 29, height: 29 },
  counter: { ...geist(615), fontSize: 10, lineHeight: 14, minWidth: 14, textAlign: 'center', color: morning.white,
    position: 'absolute', top: -4, right: -3, backgroundColor: morning.accent, borderRadius: 10, overflow: 'hidden' },
  content: { flexShrink: 1, minHeight: 0, paddingLeft: 14, paddingRight: 10 },
  scroll: { flexGrow: 0, flexShrink: 1, minHeight: 0 },
  empty: { ...geist(), color: morning.muted, paddingVertical: 16 },
  error: { ...geist(), color: morning.accent, fontSize: 13, paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center' },
  member: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingRight: 6 },
  self: { ...geist(), color: morning.muted },
  name: { ...geist('list'), color: morning.text, flex: 1 }
})
