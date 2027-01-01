import { router, type Href } from 'expo-router'
import { useMemo, useState } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useOnline } from '@/data/presence'
import { useMembers, useSelection } from '@/data/workspace'
import { directSlug } from '@/domain/conversations'
import { inbox } from '@/domain/discovery'
import { georgia, geist, morning, useMorning } from '@/theme/morning'

import { Avatar } from './avatar'
import { MorningIcon } from './morning-icon'

export function HomeActions() {
  const { phone, duo } = useMorning()
  const { top, bottom } = useSafeAreaInsets()
  const [expanded, setExpanded] = useState(false)
  const close = () => setExpanded(false)
  const alerts = useSelection(({ profile, data }) => inbox(profile, data).length) ?? 0
  const account = useSelection(({ profile }) => profile.id)
  const members = useMembers()
  const online = useOnline()
  const people = useMemo(() => {
    const ids = new Set(online)
    return members.filter(person => person.status === 'aktiv' && ids.has(person.konto))
      .sort((a, b) => a.name.localeCompare(b.name, 'de'))
  }, [members, online])
  const navigate = (path: string) => {
    close()
    router.push(path as Href)
  }
  const size = duo ? 26 : 29
  const label = people.length + ' online'
  return (
    <View style={styles.actions}>
      {people.length > 0 && (
        <Pressable accessibilityRole="button" accessibilityLabel={label + ' · Mitglieder anzeigen'}
          aria-expanded={expanded} onPress={() => setExpanded(true)} style={styles.trigger}>
          <View style={styles.dot} />
          {phone ? <Text style={styles.count}>{label}</Text> : (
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
        accessibilityHint={alerts + ' ungelesen'} style={styles.button} onPress={() => router.push('/inbox')}>
        <View style={[styles.bell, duo && styles.smallBell]}>
          <MorningIcon name="bell" size={duo ? 16 : 19} />
          {alerts > 0 && <Text maxFontSizeMultiplier={1} style={styles.counter}>{alerts > 99 ? '99+' : alerts}</Text>}
        </View>
      </Pressable>
      {expanded && (
        <Modal transparent visible onRequestClose={close}>
          <View style={[styles.surface, phone ? styles.sheet : styles.popover, { paddingTop: top + 58, paddingBottom: bottom + 12 }]}>
            <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close} />
            <View role="dialog" aria-label="Gerade online"
              style={[styles.panel, !phone && { width: duo ? 438 : 440 }]}>
              <View style={styles.line}>
                <Text accessibilityRole="header" style={styles.title}>Gerade online</Text>
                <View style={styles.dot} /><Text style={[styles.count, styles.grow]}>{people.length}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Schließen" onPress={close} style={styles.button}>
                  <MorningIcon name="close" color={morning.muted} />
                </Pressable>
              </View>
              <ScrollView style={{ flexShrink: 1 }}>
                {people.map(person => <View key={person.konto} style={[styles.line, styles.entry]}>
                  <Pressable style={[styles.line, styles.grow]} accessibilityRole="link"
                    onPress={() => navigate('/members/' + person.konto)}>
                    <Avatar morning name={person.name} size={36} />
                    <Text style={styles.name}>{person.name}{person.konto === account ? ' (du)' : ''}</Text>
                  </Pressable>
                  {person.konto !== account && <Pressable accessibilityRole="button" accessibilityLabel={'Nachricht an ' + person.name}
                    style={styles.button} onPress={() => navigate('/messages/' + encodeURIComponent(directSlug(person.name)))}>
                    <MorningIcon name="messages" color={morning.muted} />
                  </Pressable>}
                </View>)}
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  trigger: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: morning.green },
  count: { ...geist(), fontSize: 13, color: morning.muted },
  stack: { flexDirection: 'row', paddingLeft: 8 },
  frame: { borderWidth: 1.5, borderColor: morning.background, marginLeft: -8, borderRadius: 30 },
  rest: { ...geist(525), backgroundColor: morning.badge, color: morning.muted, fontSize: 11,
    textAlign: 'center', borderRadius: 30, overflow: 'hidden', paddingHorizontal: 3 },
  button: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  bell: { width: 37, height: 37, borderRadius: 20, backgroundColor: morning.card, borderColor: morning.line,
    borderWidth: 0.8, alignItems: 'center', justifyContent: 'center', boxShadow: '0px 1px 5px #341e0810' },
  smallBell: { width: 33, height: 33 },
  counter: { ...geist(615), fontSize: 10, lineHeight: 14, minWidth: 14, textAlign: 'center', color: morning.white,
    position: 'absolute', top: -4, right: -3, backgroundColor: morning.accent, borderRadius: 10, overflow: 'hidden' },
  surface: { flex: 1, paddingHorizontal: 12 },
  sheet: { justifyContent: 'flex-end', backgroundColor: '#29201829' },
  popover: { alignItems: 'flex-end', paddingRight: 30 },
  panel: { backgroundColor: morning.card, paddingVertical: 12, paddingLeft: 24, paddingRight: 12,
    borderRadius: 26, maxHeight: '100%', boxShadow: '0px 6px 32px #32221035' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52 },
  entry: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: morning.line, minHeight: 62 },
  title: { ...georgia(), fontSize: 25, color: morning.text },
  grow: { flex: 1 },
  name: { ...geist(525), color: morning.text, fontSize: 16, flex: 1 }
})
