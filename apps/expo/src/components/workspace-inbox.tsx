import { Link } from 'expo-router'
import { useMemo, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native'

import { useNow } from '@/data/use-now'
import { savePersonal, useWorkspace } from '@/data/workspace'
import { inbox } from '@/domain/discovery'
import { restricted } from '@/domain/discussion-workflow'
import { isClosed } from '@/domain/discussions'
import { noticeSubject } from '@/domain/notifications'
import { dayKey } from '@/domain/time'
import { geist, georgia, morning, useMorning } from '@/theme/morning'
import { desktopLayout } from '@/theme/tokens'

import { Avatar } from './avatar'
import { MorningIcon } from './morning-icon'
import { PanelClose } from './morning-panel'
import { showError } from './notice'
import { openLink } from './open-link'

const firstName = (name: string) => name.trim().split(/\s+/)[0]!

export function useIntroductions() {
  const { data, profile } = useWorkspace()
  return useMemo(() => data.fragen.filter(item => item.vorstellung && item.person !== profile.name && !isClosed(item) && !restricted(item.id, profile))
    .sort((a, b) => b.zeit - a.zeit).slice(0, 2).map(item => item.person), [data.fragen, profile])
}

export function useInbox(view: 'unread' | 'feed' = 'unread') {
  const { profile, data } = useWorkspace()
  const groups = useMemo(() => inbox(profile, data, view), [profile, data, view])
  const [busy, setBusy] = useState(false)
  async function mark(items: typeof groups) {
    if (busy) return
    const ids = items.flatMap(group => group.read ? [] : group.notices.map(item => item.id))
    if (!ids.length) return
    setBusy(true)
    try {
      if (!await savePersonal({ art: 'post', nummern: ids })) showError('Der Lesestatus konnte nicht gespeichert werden.')
    } finally { setBusy(false) }
  }
  return { groups, busy, mark }
}

// Reuse formatters across the session's full history.
const clock = new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' })
const date = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' })
function timestamp(time: number, now: number) {
  if (dayKey(time) === dayKey(now)) return clock.format(time)
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  if (dayKey(time) === dayKey(yesterday.getTime())) return 'Gestern'
  return date.format(time)
}

type RowsProps = {
  state: ReturnType<typeof useInbox>
  now: number
  summary?: { avatar: number; topicHeight: number }
  close?: () => void
  standalone?: boolean
}

export function InboxRows({ state: { groups, busy, mark }, now, summary, close, standalone }: RowsProps) {
  const { compact, phone, type, target } = useMorning()
  const size = compact ? desktopLayout.avatar : summary ? summary.avatar - 2 : phone ? 36 : 32
  const minHeight = compact ? desktopLayout.discussionHeight : summary ? summary.topicHeight : phone ? 74 : 62
  const meta = [styles.meta, { fontSize: type.meta }]
  const checks = standalone && groups.some(group => !group.read)
  return (summary ? groups.slice(0, 3) : groups).map(group => {
    const mention = !group.read && group.notices.find(item => item.art === 'erwaehnung')
    const first = mention || group.notices[0]!
    const { author, zeit: time } = first
    const title = author && first.art === 'erwaehnung' ? firstName(author) + ' hat dich erwähnt'
      : author && first.art === 'antwort' ? firstName(author) + ' hat dir geantwortet'
      : first.art === 'zuweisung' ? 'Neue Aufgabe für dich' : noticeSubject(first)
    const subtitle = group.title !== title ? group.title : ''
    const count = !summary && group.notices.length > 1 ? group.notices.length + ' Hinweise' : ''
    const details = [subtitle, count].filter(Boolean).join(' · ')
    const when = time ? timestamp(time, now) : ''
    const label = [group.read ? 'Gelesen' : 'Ungelesen', title, details, when].filter(Boolean).join(' · ')
    function open() {
      close?.()
      void openLink('/os/' + first.ziel)
      void mark([group])
    }
    return (
      <View key={group.key} style={styles.line}>
        <Pressable role="button" accessibilityLabel={label} onPress={open}
          style={({ pressed }) => [styles.row, { minHeight, marginRight: checks && group.read ? target : 0 }, pressed && styles.pressed]}>
          <View>
            {author ? <Avatar morning name={author} size={size} />
              : <View style={[styles.center, !compact && styles.bell, { width: size, height: size }]}>
                  <MorningIcon name="bell" color={compact ? morning.muted : morning.accent} size={16} />
                </View>}
            {!group.read && <View style={[styles.dot, summary && styles.homeDot]} />}
          </View>
          <View style={styles.detail}>
            <Text style={[summary ? styles.topic : styles.title, group.read && styles.read, { fontSize: type.body }]} numberOfLines={2}>{title}</Text>
            {!!details && <Text style={meta} numberOfLines={standalone ? 2 : 1}>{details}</Text>}
          </View>
          {!!when && <Text style={[meta, !!details && styles.time]} numberOfLines={1}>{when}</Text>}
        </Pressable>
        {standalone && !group.read && (
          <Pressable role="button" accessibilityLabel="Als gelesen markieren" accessibilityHint={group.title}
            disabled={busy} onPress={() => mark([group])}
            style={({ pressed }) => [styles.center, { width: target, height: target }, (busy || pressed) && styles.pressed]}>
            <MorningIcon name="check" color={morning.accent} />
          </Pressable>
        )}
      </View>
    )
  })
}

function Shortcuts({ close }: { close: () => void }) {
  const { compact, phone, type } = useMorning()
  const stacked = phone && !compact
  const people = useIntroductions()
  const avatars = people.length ? (
    <View style={styles.line}>
      {people.map((name, i) => <View key={name + i} style={i > 0 && styles.overlap}>
        <Avatar morning name={name} size={compact ? desktopLayout.avatar : phone ? 25 : 21} />
      </View>)}
    </View>
  ) : <MorningIcon name="members" />
  const items = [
    { href: '/questions/introductions', title: 'Vorstellungen', icon: avatars,
      detail: people.length ? people.map(firstName).join(' und ') + (people.length === 1 ? ' ist neu.' : ' sind neu.') : '' },
    { href: '/updates', title: 'Neu in MITTE OS', detail: 'Letzte Änderungen', icon: <MorningIcon name="history" /> }
  ] as const
  return (
    <View style={!stacked && styles.tiles}>
      {items.map(item => (
        <Link key={item.href} href={item.href} asChild>
          <Pressable accessibilityRole="link" accessibilityLabel={item.title} onPress={close} style={stacked ? styles.shortcut : styles.tile}>
            <View style={[styles.line, stacked ? styles.symbol : styles.tileTop]}>
              {item.icon}
              {!stacked && <MorningIcon name="next" size={14} color={morning.muted} />}
            </View>
            <Text style={[styles.title, { fontSize: type.body }, stacked && styles.flex]}>{item.title}</Text>
            {stacked ? <MorningIcon name="next" size={16} color={morning.muted} />
              : !!item.detail && <Text style={[styles.meta, { fontSize: type.meta }]} numberOfLines={1}>{item.detail}</Text>}
          </Pressable>
        </Link>
      ))}
    </View>
  )
}

type InboxProps = { close: () => void; dismiss?: () => void; standalone?: boolean }

export function WorkspaceInbox({ close, dismiss, standalone }: InboxProps) {
  const { compact, phone, type, target } = useMorning()
  const { height, fontScale } = useWindowDimensions()
  const stacked = phone || fontScale > 1.1
  const state = useInbox('feed')
  const { groups, busy, mark } = state
  const now = useNow()
  const heading = <Text role="heading" aria-level={1} style={[styles.heading, compact
    ? { ...geist(desktopLayout.sectionWeight), fontSize: type.section }
    : { ...georgia(), fontSize: phone ? 26 : 21 }]}>Posteingang</Text>
  const all = groups.some(group => !group.read) && (
    <Pressable role="button" disabled={busy} onPress={() => mark(groups)}
      style={({ pressed }) => [styles.action, { minHeight: target }, (pressed || busy) && styles.pressed]}>
      <MorningIcon name="doubleCheck" color={morning.accent} size={16} />
      <Text style={[styles.accent, { fontSize: type.action }]}>{standalone ? 'Alle' : 'Alles'} als gelesen markieren</Text>
    </Pressable>
  )
  // Keep shortcuts reachable in a long feed, but let them scroll on short or zoomed screens.
  const pinFooter = height / fontScale >= 560
  const footer = (
    <>
      <Shortcuts close={close} />
      {standalone && (
        <Link href="/account/notifications" asChild>
          <Pressable accessibilityRole="link" onPress={close} style={styles.shortcut}>
            <MorningIcon name="settings" color={morning.accent} />
            <Text style={[styles.accent, { fontSize: type.body }]}>Benachrichtigungen einstellen</Text>
          </Pressable>
        </Link>
      )}
    </>
  )
  return (
    <View style={[styles.panel, { paddingHorizontal: phone && !compact ? 20 : 16 }]}>
      <View style={phone && styles.divider}>
        <View style={styles.header}>
          <View style={styles.flex}>
            {standalone ? heading : (
              <Link href="/inbox" asChild>
                <Pressable accessibilityRole="link" accessibilityLabel="Vollständigen Posteingang öffnen" onPress={close}
                  style={StyleSheet.flatten([styles.action, { minHeight: target }])}>
                  {heading}
                  <MorningIcon name="next" size={14} color={morning.muted} />
                </Pressable>
              </Link>
            )}
          </View>
          {!stacked && all}
          <PanelClose onPress={dismiss ?? close} />
        </View>
        {stacked && all}
      </View>
      <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled">
        {groups.length ? <InboxRows state={state} now={now} close={close} standalone={standalone} /> : (
          <View style={styles.empty}>
            <MorningIcon name="check" color={morning.muted} />
            <Text style={[styles.meta, { fontSize: type.body, flexShrink: 1 }]}>Du bist auf dem Laufenden.</Text>
          </View>
        )}
        {!pinFooter && footer}
      </ScrollView>
      {pinFooter && footer}
    </View>
  )
}

const styles = StyleSheet.create({
  panel: { flexShrink: 1, minHeight: 0, paddingVertical: 12 },
  scroll: { flexGrow: 0, flexShrink: 1, minHeight: 0 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heading: { color: morning.text, letterSpacing: -0.5, flexShrink: 1 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: morning.line },
  action: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start' },
  accent: { ...geist(525), color: morning.accent, flexShrink: 1 },
  pressed: { opacity: 0.6 },
  flex: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 },
  bell: { borderRadius: 30, backgroundColor: morning.selected },
  dot: { position: 'absolute', top: -1, right: -1, width: 10, height: 10, borderRadius: 5, borderWidth: 1.5, borderColor: morning.card, backgroundColor: morning.accent },
  homeDot: { borderColor: morning.background },
  detail: { flex: 1, gap: 1 },
  title: { ...geist(525), color: morning.text, letterSpacing: -0.1, lineHeight: 21 },
  read: { ...geist(), color: morning.muted },
  topic: { ...geist('list'), color: morning.text, letterSpacing: -0.1, lineHeight: 21 },
  meta: { ...geist(), color: morning.muted, lineHeight: 17 },
  time: { maxWidth: '25%', marginBottom: 18 },
  empty: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 26 },
  shortcut: { flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: 54, borderTopWidth: StyleSheet.hairlineWidth, borderColor: morning.line },
  symbol: { width: 44, justifyContent: 'center' },
  overlap: { marginLeft: -7, borderWidth: 1, borderColor: morning.card, borderRadius: 40 },
  tiles: { flexDirection: 'row', gap: 8, paddingVertical: 6 },
  tile: { flex: 1, borderRadius: 14, padding: 12, backgroundColor: morning.sidebar, gap: 2 },
  tileTop: { minHeight: 24, marginBottom: 4, justifyContent: 'space-between' }
})
