import { router } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Button } from '@/components/button'
import { showNotice } from '@/components/notice'
import { openLink } from '@/components/open-link'
import { Page } from '@/components/page'
import { LoadingState, openServicePage, Review } from '@/components/private-page'
import { ReportButton } from '@/components/report-button'
import { T } from '@/components/text'
import { usePrivateResource, usePrivateWrite } from '@/data/private-resource'
import { useConversations } from '@/data/use-conversations'
import { useNow } from '@/data/use-now'
import { useWorkspace } from '@/data/workspace'
import { admission, answerCommand, answerNames, attendanceNames, eventStatus, eventTime, expired, joinTarget, placeName } from '@/domain/events'
import type { Answer, EventSource, Meeting } from '@/domain/events'
import { spacing } from '@/theme/tokens'

import { deliveryNotice, EventEditor } from './event-editor'
import { EventRecordings } from './event-recordings'

function SourceLink({ source }: { source: EventSource }) {
  const conversations = useConversations()
  if (source.art === 'chat') {
    const room = conversations.find(room => room.messages.some(message => message.id === source.id))
    return room && <Button variant="plain" label="Zum Gespräch" onPress={() => router.push(`/messages/${encodeURIComponent(room.slug)}`)} />
  }
  const label = { frage: 'Zur Diskussion', aufgabe: 'Zur Aufgabe', wissen: 'Zum Artikel' }[source.art]
  return <Button variant="plain" label={label} onPress={() => openLink('/os/' + source.art + '/' + source.id)} />
}

const participation = { ja: 'Zusagen', vielleicht: 'Vielleicht', nein: 'Ablehnen' }
function Answers({ selected, busy, onSelect, attendance = false }: {
  selected?: Answer | null; busy: boolean; onSelect: (choice: Answer) => void; attendance?: boolean
}) {
  return (
    <View style={styles.row}>
      {(Object.keys(answerNames) as Answer[]).map(choice => (
        <Button key={choice} label={attendance ? participation[choice] : answerNames[choice]}
          variant={selected === choice ? 'primary' : 'secondary'} aria-pressed={selected === choice}
          disabled={busy} onPress={() => onSelect(choice)} />
      ))}
    </View>
  )
}

export function EventDetailScreen({ id }: { id: string }) {
  const { profile, data } = useWorkspace()
  const path = `/api/termine/${id}` as const
  const now = useNow()
  const valid = !!profile.konferenz && /^[a-z0-9-]{1,80}$/i.test(id)
  const { value: meeting, error, reload, replace } = usePrivateResource<Meeting>(valid ? path : null, 15_000)
  const { submit, busy } = usePrivateWrite()
  const [fixed, setFixed] = useState<boolean>()
  const [review, setReview] = useState<{ action: 'absagen' | 'ausblenden'; revision: number }>()
  const back = <View style={styles.row}><Button label="Alle Termine" variant="plain" onPress={() => router.navigate('/events')} /></View>
  if (!meeting) return (
    <Page title="Termin">
      {back}
      {valid ? <LoadingState error={error} reload={reload} /> : <T>Dieser Termin ist für dich nicht verfügbar.</T>}
    </Page>
  )
  const own = profile.id === meeting.von
  const ended = expired(meeting, now)
  const target = joinTarget(meeting, profile.konferenz, now)
  const name = (id: number) => data.konten.find(member => member.konto === id)?.name ?? 'Ehemaliges Mitglied'
  const participant = (id: number) => {
    const choice = meeting.teilnahmen?.[id]?.wahl
    return id === meeting.von ? 'Organisation' : choice ? attendanceNames[choice] : 'Offen'
  }
  const cancel = review?.action === 'absagen'
  async function update(command: object) {
    const result = await submit<Meeting>(path, { method: 'PUT', json: command })
    setReview(undefined)
    if (!result) return reload()
    if (review?.action === 'ausblenden') {
      showNotice('Aus deiner Liste entfernt.')
      return router.replace('/events/archive')
    }
    replace({ ...result, teilnehmerMails: meeting?.teilnehmerMails })
    showNotice(result.abgesagt ? 'Termin abgesagt.' : 'Antwort gespeichert.')
    await reload()
  }
  function reply(choice: Answer, time?: number) {
    const command = answerCommand(meeting!, profile.id, choice, Date.now(), time)
    if (command) void update(command)
  }
  if (fixed !== undefined && own && !ended) return (
    <Page title={fixed && !meeting.zeit ? 'Termin festlegen' : 'Termin ändern'}>
      <T variant="heading">{meeting.titel} · {meeting.dauer} Min.</T>
      <EventEditor meeting={meeting} fixed={fixed} close={() => setFixed(undefined)} refresh={reload} saved={result => {
        setFixed(undefined)
        replace(result)
        showNotice('Termin gespeichert.')
        void reload()
      }} />
    </Page>
  )

  return (
    <Page title={meeting.titel}>
      {back}
      {!!error && <LoadingState error={error} reload={reload} />}
      <View style={styles.group}>
        <T variant="heading">{eventStatus(meeting, profile.id, now)} · {meeting.dauer} Min. · Privat</T>
        {!!meeting.zeit && <T>{eventTime(meeting.zeit)} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</T>}
        {!ended && <T selectable>{placeName(meeting.ort)}</T>}
      </View>
      {target && <Button icon="video" label="Videoanruf beitreten" onPress={() => {
        const link = joinTarget(meeting, profile.konferenz, Date.now())
        if (!link) return reload()
        if (meeting.ort.art === 'livekit') openServicePage(`/os/konferenz/${meeting.id}`)
        else void openLink(link)
      }} />}
      {!ended && !!meeting.zeit && !target && meeting.ort.art !== 'adresse' && (
        <T muted>{meeting.ort.art === 'livekit' && profile.konferenz === 'fehlt'
          ? 'MITTE Video ist hier nicht eingerichtet.' : 'Einlass ab ' + eventTime(admission(meeting)) + ' (15 Min. vor Beginn).'}</T>
      )}
      {!!meeting.zeit && !own && !ended && (
        <>
          <T variant="heading">Bist du dabei?</T>
          <T muted>Alle Eingeladenen sehen deine Antwort.{!!meeting.kalenderstand && ' Die Organisation erhält sie auch im Kalender.'}</T>
          <Answers attendance selected={meeting.teilnahmen?.[profile.id]?.wahl} busy={busy || review?.revision === meeting.version} onSelect={reply} />
        </>
      )}
      {!meeting.zeit && !meeting.abgesagt && (
        <>
          <T variant="heading">{ended ? 'Die Terminfindung ist beendet.' : 'Wann kannst du?'}</T>
          <T muted>Zeitzone · {Intl.DateTimeFormat().resolvedOptions().timeZone}</T>
          {!ended && <T muted>Jede Auswahl wird sofort gespeichert und ist für alle Eingeladenen sichtbar.</T>}
          {meeting.zeiten.map((time, index) => {
            const names = meeting.kreis.flatMap(account => {
              const choice = meeting.antworten[account]?.[index]
              return choice ? [name(account) + ' · ' + answerNames[choice]] : []
            })
            return (
              <View key={time} style={styles.group}>
                <T variant="label">{eventTime(time)}{time <= now && ' · vorbei'}</T>
                {time > now && <Answers busy={busy || review?.revision === meeting.version} selected={meeting.antworten[profile.id]?.[index]} onSelect={choice => reply(choice, time)} />}
                <T muted>{names.join(', ') || 'Noch keine Antworten.'}</T>
              </View>
            )
          })}
        </>
      )}
      <View style={styles.group}>
        <T variant="heading" role="heading">Teilnehmende · {meeting.kreis.length}</T>
        {meeting.kreis.map(account => (
          <View key={account}>
            <T variant="label">{name(account)}{(meeting.zeit || account === meeting.von) && ' · ' + participant(account)}</T>
            {!!meeting.teilnehmerMails?.[account] && <T variant="small" muted selectable>{meeting.teilnehmerMails[account]}</T>}
          </View>
        ))}
      </View>
      {!!meeting.zeit && (
        <Button label={meeting.abgesagt ? 'Absage herunterladen' : own ? 'In Kalender eintragen' : 'Termin herunterladen'} icon="calendar"
          variant="secondary" onPress={() => openServicePage(`${path}/kalender.ics${own && !meeting.abgesagt ? '?eintrag=1' : ''}`)} />
      )}
      {review && review.revision === meeting.version ? (
        <Review confirm={cancel ? 'Jetzt absagen' : 'Entfernen'} busy={busy} onCancel={() => setReview(undefined)}
          onConfirm={() => update({ aktion: review.action, version: meeting.version, ...(cancel && profile.terminversand && { perMail: true }) })}>
          <T variant="label">{meeting.titel}</T>
          {cancel ? <T>Absage für alle Eingeladenen · {meeting.kreis.map(name).join(', ')}. {deliveryNotice(profile)}</T>
            : <T>Der Termin verschwindet nur aus deiner Übersicht. Keine E-Mail. Einträge im Kalender bleiben erhalten.</T>}
        </Review>
      ) : (
        <>
          {review && <T role="alert">Der Termin wurde geändert. Prüfe den aktuellen Stand.</T>}
          {own && !ended && (
            <View style={styles.row}>
              {!meeting.zeit && <Button label="Termin festlegen" disabled={busy} onPress={() => setFixed(true)} />}
              <Button variant="secondary" label="Termin ändern" disabled={busy} onPress={() => setFixed(!!meeting.zeit)} />
              <Button variant="plain" label={meeting.zeit ? 'Termin absagen' : 'Terminfindung abbrechen'} disabled={busy}
                onPress={() => setReview({ action: 'absagen', revision: meeting.version })} />
            </View>
          )}
          {ended && <Button variant="plain" label="Aus meiner Liste entfernen" disabled={busy}
            onPress={() => setReview({ action: 'ausblenden', revision: meeting.version })} />}
        </>
      )}
      {meeting.quelle && <SourceLink source={meeting.quelle} />}
      {profile.aufnahmen && <EventRecordings eventId={id} />}
      <Button variant="plain" label="Aktualisieren" disabled={busy} onPress={reload} />
      <ReportButton section="termine" id={id} author={name(meeting.von)} revision={meeting.version} />
    </Page>
  )
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  group: { gap: spacing.sm }
})
