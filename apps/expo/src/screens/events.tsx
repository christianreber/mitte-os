import { Link, router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

import { Button } from '@/components/button'
import { Icon } from '@/components/icon'
import { Chips, Empty, Row, Section } from '@/components/list'
import { GuestStack, JoinButton, PrivateBadge } from '@/components/meeting'
import { MorningIcon } from '@/components/morning-icon'
import { showNotice } from '@/components/notice'
import { Page } from '@/components/page'
import { LoadingState, openServicePage } from '@/components/private-page'
import { T } from '@/components/text'
import { useMeetings } from '@/data/use-meetings'
import { useNow } from '@/data/use-now'
import { useWorkspace } from '@/data/workspace'
import { eventList, eventStatus, joinTarget } from '@/domain/events'
import type { EventSource, Meeting } from '@/domain/events'
import { clock, dayKey } from '@/domain/time'
import { geist, morning, useMorning } from '@/theme/morning'
import { spacing } from '@/theme/tokens'

import { EventEditor } from './event-editor'

function EventRow({ entry, now, reload }: { entry: Meeting; now: number; reload: () => void }) {
  const { profile } = useWorkspace()
  const { type, phone, compact } = useMorning()
  const start = entry.zeit
  const date = start && new Date(start)
  const status = eventStatus(entry, profile.id, now)
  const today = !!start && dayKey(start) === dayKey(now)
  const ready = !!joinTarget(entry, profile.konferenz, now)
  const when = start ? clock(start) + '–' + clock(start + entry.dauer * 60_000) + ' Uhr'
    : entry.zeiten.length + ' Vorschläge · ' + entry.dauer + ' Min.'
  const location = entry.ort.art === 'livekit' ? 'MITTE Video' : entry.ort.art === 'link' ? 'Videolink' : entry.ort.wert
  const meta = { fontSize: type.meta, lineHeight: type.meta + 5 }
  return (
    <View style={[styles.event, today && !compact && styles.today]}>
      <Link href={`/events/${entry.id}`} asChild>
        <Pressable accessibilityRole="link" style={StyleSheet.flatten([styles.link, { minHeight: compact ? 62 : 74 }])}>
          {date ? <View style={styles.date}>
            <Text style={[styles.month, today && styles.accent]}>{date.toLocaleDateString('de-DE', { month: 'short' }).replace('.', '').toUpperCase()}</Text>
            <Text style={styles.day}>{date.getDate()}</Text>
          </View> : <View style={styles.poll}><MorningIcon name="calendar" size={18} color={morning.accent} /></View>}
          <View style={styles.description}>
            <View style={styles.line}>
              <Text numberOfLines={compact ? undefined : 2} style={[styles.title, compact && geist('list'), { fontSize: type.body }]}>{entry.titel}</Text>
              {phone ? <MorningIcon name="lock" size={12} color={morning.muted} /> : <PrivateBadge />}
            </View>
            <Text style={[styles.meta, meta]} numberOfLines={compact ? undefined : 2}>
              {when}{start ? ' · ' + location : ''}{status !== 'Geantwortet' ? ' · ' + status : ''}
            </Text>
          </View>
          {!ready && <>
            {status === 'Geantwortet' ? <Text style={[styles.answered, meta]}>{status}</Text>
              : (compact || !phone) && <GuestStack accounts={entry.kreis} />}
            <MorningIcon name="next" size={14} color={morning.muted} />
          </>}
        </Pressable>
      </Link>
      {ready && <JoinButton meeting={entry} now={now} reload={reload} />}
    </View>
  )
}

function eventSections(entries: Meeting[], now: number, archive: boolean) {
  if (archive) return [{ title: 'Vergangen und abgesagt', entries }]
  const nextMonday = new Date(now)
  nextMonday.setHours(0, 0, 0, 0)
  nextMonday.setDate(nextMonday.getDate() + 7 - (nextMonday.getDay() + 6) % 7)
  const sections = ['Heute', 'Diese Woche', 'Später', 'Terminfindung'].map(title => ({ title, entries: [] as Meeting[] }))
  for (const entry of entries) {
    const index = !entry.zeit ? 3 : dayKey(entry.zeit) === dayKey(now) ? 0 : entry.zeit < nextMonday.getTime() ? 1 : 2
    sections[index]!.entries.push(entry)
  }
  return sections.filter(section => section.entries.length)
}

/** Private invitations must never be embedded in the text, shared comments or chat history. */
export function EventSourcePanel({ source }: { source: EventSource }) {
  const { profile } = useWorkspace()
  const now = useNow()
  const enabled = !!profile.konferenz && !!source.id
  const { value, reload } = useMeetings(enabled)
  if (!enabled) return null
  const meetings = value?.filter(entry => entry.quelle?.art === source.art && entry.quelle.id === source.id) ?? []
  const schedule = <Button label="Termin planen" variant="plain" icon="calendar" onPress={() => router.push({
    pathname: '/events', params: { source: source.art, entry: source.id }
  })} />
  // The chat composer must leave room for messages even if the group has many invitations.
  if (source.art === 'chat') return (
    <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={styles.chat}>
      {schedule}
      {meetings.map(entry => <View key={entry.id} style={styles.chatEvent}>
        <Row compact lines={1} title={entry.titel} href={`/events/${entry.id}`} leading={<Icon name="calendar" />} />
      </View>)}
    </ScrollView>
  )
  return (
    <View>
      {meetings.map(entry => <EventRow key={entry.id} now={now} entry={entry} reload={reload} />)}
      {schedule}
    </View>
  )
}

const groups = [{ label: 'Anstehend', value: 'upcoming' }, { label: 'Vergangen und abgesagt', value: 'archive' }]
export function EventsScreen({ archive = false }: { archive?: boolean }) {
  const { profile } = useWorkspace()
  const now = useNow()
  const { source: kind, entry } = useLocalSearchParams<{ source?: string; entry?: string }>()
  const source: EventSource | undefined = kind && ['frage', 'aufgabe', 'wissen', 'chat'].includes(kind) && entry && /^[a-z0-9-]{1,80}$/.test(entry)
    ? { art: kind as EventSource['art'], id: entry } : undefined
  const [fixed, setFixed] = useState<boolean | undefined>(source ? false : undefined)
  const { value, error, reload } = useMeetings(!!profile.konferenz && fixed === undefined)
  if (!profile.konferenz) return <Page title="Termine"><T muted>Termine sind hier noch nicht verfügbar.</T></Page>
  if (fixed !== undefined) return (
    <Page title={source ? 'Termin planen' : 'Neuer Termin'}>
      <EventEditor fixed={fixed} source={source} close={() => {
        if (source && router.canGoBack()) router.back()
        else if (source) router.replace('/events')
        else setFixed(undefined)
      }} saved={result => {
        showNotice('Termin gespeichert.')
        setFixed(undefined)
        if (source) router.replace(`/events/${result.id}`)
        else router.push(`/events/${result.id}`)
      }} />
    </Page>
  )
  const entries = eventList(value ?? [], now, archive)
  return (
    <Page title="Termine" actions={[{ label: 'Neuer Termin', icon: 'add', onPress: () => setFixed(true) }]}>
      <View style={styles.row}>
        <Button label="Termin finden" variant="plain" icon="calendar" onPress={() => setFixed(false)} />
        {profile.terminTestpost && <Button variant="plain" label="Testpostfach" onPress={() => openServicePage('/api/termine/testpost')} />}
      </View>
      <Chips label="Termine" options={groups} value={archive ? 'archive' : 'upcoming'}
        onChange={value => router.replace(value === 'archive' ? '/events/archive' : '/events')} />
      {(!value || error) && <LoadingState error={error} reload={reload} />}
      {value && !entries.length && <Empty icon="calendar" text="Hier gibt es noch keine Termine." />}
      {entries.length > 0 && eventSections(entries, now, archive).map(section => (
        <Section key={section.title} title={section.title}>
          {section.entries.map(entry => <EventRow key={entry.id} now={now} entry={entry} reload={reload} />)}
        </Section>
      ))}
    </Page>
  )
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  event: { flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: morning.line },
  today: { paddingHorizontal: 12, borderWidth: 1, borderRadius: 16, backgroundColor: morning.card, marginVertical: 4,
    boxShadow: '0px 2px 6px #3627170A' },
  link: { flex: 1, flexDirection: 'row', alignItems: 'center', minWidth: 0, gap: 11, paddingVertical: 8 },
  date: { width: 40, minHeight: 40, justifyContent: 'center', alignItems: 'center', borderRadius: 10,
    borderWidth: 1, borderColor: morning.line, backgroundColor: morning.card },
  month: { ...geist(615), fontSize: 10, lineHeight: 13, color: morning.muted },
  accent: { color: morning.accent },
  day: { ...geist(615), fontSize: 16, lineHeight: 18, color: morning.text },
  poll: { width: 40, height: 40, backgroundColor: morning.selected, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  description: { flex: 1, minWidth: 0, gap: 3 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  title: { ...geist(615), color: morning.text, flexShrink: 1 },
  meta: { ...geist(), color: morning.muted },
  answered: { ...geist(525), color: morning.green },
  chat: { flexGrow: 0 }, chatEvent: { maxWidth: 240 }
})
