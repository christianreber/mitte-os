import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'

import { Button } from '@/components/button'
import { Icon } from '@/components/icon'
import { Chips, Empty, Row, Section } from '@/components/list'
import { showNotice } from '@/components/notice'
import { Page } from '@/components/page'
import { LoadingState, openServicePage } from '@/components/private-page'
import { T } from '@/components/text'
import { usePrivateResource } from '@/data/private-resource'
import { useNow } from '@/data/use-now'
import { useWorkspace } from '@/data/workspace'
import { eventList, eventStatus, eventTime, relevantEvent } from '@/domain/events'
import type { EventSource, Meeting } from '@/domain/events'
import { spacing } from '@/theme/tokens'

import { EventEditor } from './event-editor'

function EventRow({ entry, now }: { entry: Meeting; now: number }) {
  const { profile } = useWorkspace()
  const when = entry.zeit ? eventTime(entry.zeit) : entry.zeiten.length + ' Vorschläge'
  return <Row href={`/events/${entry.id}`} title={entry.titel} leading={<Icon name="calendar" />}
    subtitle={when + ' · ' + entry.dauer + ' Min. · ' + eventStatus(entry, profile.id, now)} />
}

export function EventListPreview() {
  const { profile } = useWorkspace()
  const { value } = usePrivateResource<Meeting[]>(profile.konferenz ? '/api/termine' : null, 15_000)
  const now = useNow()
  const entries = eventList(value ?? [], now, false).filter(entry => relevantEvent(entry, profile.id, now)).slice(0, 3)
  if (!entries.length) return null
  return (
    <Section title="Deine Termine" action={{ label: 'Alle ansehen', href: '/events' }}>
      {entries.map(entry => <EventRow key={entry.id} now={now} entry={entry} />)}
    </Section>
  )
}

/** Private invitations must never be embedded in the text, shared comments or chat history. */
export function EventSourcePanel({ source }: { source: EventSource }) {
  const { profile } = useWorkspace()
  const now = useNow()
  const enabled = !!profile.konferenz && !!source.id
  const { value } = usePrivateResource<Meeting[]>(enabled ? '/api/termine' : null, 15_000)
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
      {meetings.map(entry => <EventRow key={entry.id} now={now} entry={entry} />)}
      {schedule}
    </View>
  )
}

const groups = [{ label: 'Anstehend', value: 'upcoming' }, { label: 'Vergangen & abgesagt', value: 'archive' }]
export function EventsScreen({ archive = false }: { archive?: boolean }) {
  const { profile } = useWorkspace()
  const now = useNow()
  const { source: kind, entry } = useLocalSearchParams<{ source?: string; entry?: string }>()
  const source: EventSource | undefined = kind && ['frage', 'aufgabe', 'wissen', 'chat'].includes(kind) && entry && /^[a-z0-9-]{1,80}$/.test(entry)
    ? { art: kind as EventSource['art'], id: entry } : undefined
  const [fixed, setFixed] = useState<boolean | undefined>(source ? false : undefined)
  const { value, error, reload } = usePrivateResource<Meeting[]>(profile.konferenz && fixed === undefined ? '/api/termine' : null, 15_000)
  if (!profile.konferenz) return <Page title="Termine"><T muted>Termine sind hier noch nicht verfügbar.</T></Page>
  if (fixed !== undefined) return (
    <Page title="Termin planen">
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
    <Page title="Termine">
      <View style={styles.row}>
        <Button label="Fester Termin" icon="add" onPress={() => setFixed(true)} />
        <Button label="Termin finden" variant="secondary" icon="calendar" onPress={() => setFixed(false)} />
        {profile.terminTestpost && <Button variant="plain" label="Testpostfach" onPress={() => openServicePage('/api/termine/testpost')} />}
      </View>
      <Chips label="Termine" options={groups} value={archive ? 'archive' : 'upcoming'}
        onChange={value => router.replace(value === 'archive' ? '/events/archive' : '/events')} />
      {(!value || error) && <LoadingState error={error} reload={reload} />}
      {value && !entries.length && <Empty icon="calendar" text="Hier gibt es noch keine Termine." />}
      {entries.length > 0 && (
        <Section title="Nur für Eingeladene">
          {entries.map(entry => <EventRow key={entry.id} now={now} entry={entry} />)}
        </Section>
      )}
    </Page>
  )
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chat: { flexGrow: 0 }, chatEvent: { maxWidth: 240 }
})
