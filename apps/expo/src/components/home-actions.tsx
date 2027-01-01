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
  const { phone, compact, type, header, target } = useMorning()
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
  const size = compact ? 22 : 26
  const button = [styles.button, { minWidth: target, minHeight: target }]
  const label = people.length + ' online'
  return (
    <View style={styles.actions}>
      {people.length > 0 && (
        <Pressable accessibilityRole="button" accessibilityLabel={label + ' · Mitglieder anzeigen'}
          aria-expanded={expanded} onPress={() => setExpanded(true)} style={[styles.trigger, { minHeight: target, minWidth: target }]}>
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
        accessibilityHint={alerts + ' ungelesen'} style={button} onPress={() => router.push('/inbox')}>
        <View style={[styles.bell, compact && styles.smallBell]}>
          <MorningIcon name="bell" size={compact ? 16 : 18} />
          {alerts > 0 && <Text maxFontSizeMultiplier={1} style={styles.counter}>{alerts > 99 ? '99+' : alerts}</Text>}
        </View>
      </Pressable>
      {expanded && (
        <Modal transparent visible onRequestClose={close}>
          <View style={[styles.surface, phone ? styles.sheet : styles.popover, { paddingTop: top + header, paddingBottom: bottom + 12 }]}>
            <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={close} />
            <View role="dialog" aria-label="Gerade online"
              style={[styles.panel, !phone && styles.floating, compact && styles.compact]}>
              <View style={styles.line}>
                <Text accessibilityRole="header" style={[styles.title, { fontSize: phone ? 21 : 18 }]}>Gerade online</Text>
                <View style={styles.dot} /><Text style={[styles.count, styles.grow]}>{people.length}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Schließen" onPress={close} style={button}>
                  <MorningIcon name="close" color={morning.muted} size={16} />
                </Pressable>
              </View>
              <ScrollView style={{ flexShrink: 1 }}>
                {people.map(person => <View key={person.konto} style={[styles.line, styles.entry]}>
                  <Pressable style={[styles.line, styles.grow, { minHeight: compact ? 36 : 44, paddingVertical: 5 }]} accessibilityRole="link"
                    onPress={() => navigate('/members/' + person.konto)}>
                    <Avatar morning name={person.name} size={compact ? 26 : 32} />
                    <Text style={[styles.name, { fontSize: type.body }]}>{person.name}{person.konto === account ? ' (du)' : ''}</Text>
                  </Pressable>
                  {person.konto !== account && <Pressable accessibilityRole="button" accessibilityLabel={'Nachricht an ' + person.name}
                    style={button} onPress={() => navigate('/messages/' + encodeURIComponent(directSlug(person.name)))}>
                    <MorningIcon name="messages" color={morning.muted} size={compact ? 16 : 18} />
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
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  trigger: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: morning.green },
  count: { ...geist(), fontSize: 13, color: morning.muted },
  stack: { flexDirection: 'row', paddingLeft: 8 },
  frame: { borderWidth: 1.5, borderColor: morning.background, marginLeft: -8, borderRadius: 30 },
  rest: { ...geist(525), backgroundColor: morning.badge, color: morning.muted, fontSize: 11,
    textAlign: 'center', borderRadius: 30, overflow: 'hidden', paddingHorizontal: 3 },
  button: { alignItems: 'center', justifyContent: 'center' },
  bell: { width: 34, height: 34, borderRadius: 18, backgroundColor: morning.card, borderColor: morning.line,
    borderWidth: 0.8, alignItems: 'center', justifyContent: 'center', boxShadow: '0px 1px 5px #341e0810' },
  smallBell: { width: 29, height: 29 },
  counter: { ...geist(615), fontSize: 10, lineHeight: 14, minWidth: 14, textAlign: 'center', color: morning.white,
    position: 'absolute', top: -4, right: -3, backgroundColor: morning.accent, borderRadius: 10, overflow: 'hidden' },
  surface: { flex: 1, paddingHorizontal: 12 },
  sheet: { justifyContent: 'flex-end', backgroundColor: '#29201829' },
  popover: { alignItems: 'flex-end', paddingRight: 18 },
  panel: { backgroundColor: morning.card, paddingVertical: 6, paddingLeft: 16, paddingRight: 8,
    borderRadius: 18, maxHeight: '100%', boxShadow: '0px 4px 18px #32221020' },
  floating: { width: 316, borderWidth: StyleSheet.hairlineWidth, borderColor: morning.line, borderRadius: 14 },
  compact: { paddingVertical: 4 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 },
  entry: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: morning.line },
  title: { ...georgia(), color: morning.text, flexShrink: 1 },
  grow: { flex: 1 },
  name: { ...geist('list'), color: morning.text, flex: 1 }
})
