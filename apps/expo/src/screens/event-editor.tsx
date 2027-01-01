import { randomUUID } from 'expo-crypto'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import { Anchor } from '@/components/anchor'
import { Avatar } from '@/components/avatar'
import { Button, IconButton } from '@/components/button'
import { Choice } from '@/components/choice'
import { DateField } from '@/components/date-field'
import { Field } from '@/components/form'
import { Row } from '@/components/list'
import { PrivateBadge } from '@/components/meeting'
import { MorningIcon } from '@/components/morning-icon'
import { showError } from '@/components/notice'
import { Review } from '@/components/private-page'
import { T } from '@/components/text'
import { useFormDraft } from '@/data/drafts'
import { useMeetingWrite } from '@/data/use-meetings'
import { useNow } from '@/data/use-now'
import { useWorkspace } from '@/data/workspace'
import { eventTime, guestOptions, localTime, nextDay, parseTime, planEvent } from '@/domain/events'
import type { EventDraft, EventSource, Meeting, Place } from '@/domain/events'
import type { Profile } from '@/domain/types'
import { geist, morning, useMorning } from '@/theme/morning'
import { colors, desktopLayout, spacing } from '@/theme/tokens'

type Props = {
  meeting?: Meeting; source?: EventSource; fixed: boolean; close: () => void; saved: (meeting: Meeting) => void; refresh?: () => void
}

export function deliveryNotice(profile: Profile) {
  if (profile.terminTestpost) return 'Lokaler Test. Alle E-Mails bleiben im Testpostfach.'
  if (!profile.terminversand) return 'Es wird keine E-Mail verschickt.'
  return 'Je nach Einstellung erhalten du und die betroffenen Gäste eine E-Mail oder Kalendereinladung.'
}

const modeOptions = [{ value: 'fixed', label: 'Fester Termin' }, { value: 'poll', label: 'Termin finden' }]
const locations = [{ value: 'livekit', label: 'MITTE Video' }, { value: 'link', label: 'Eigener Videolink' }, { value: 'adresse', label: 'Vor Ort' }]

export function EventEditor({ meeting, source = meeting?.quelle, fixed, close, saved, refresh }: Props) {
  const { profile, data } = useWorkspace()
  const { target, type, compact } = useMorning()
  const { submit, busy } = useMeetingWrite()
  const { members, suggested, title, available } = guestOptions(data, profile, source)
  const now = useNow()
  const [query, setQuery] = useState('')
  const [review, setReview] = useState(false)
  const chat = source?.art === 'chat'
  const video = profile.konferenz !== 'fehlt'
  const choosing = meeting && fixed && !meeting.zeit
  const context = meeting?.id ?? (source ? source.art + '/' + source.id : 'new')
  const key = `event/${profile.id}/${context}/${fixed}`
  const [initial] = useState<EventDraft>(() => {
    const next = Math.ceil(now / 3_600_000) * 3_600_000 + 3_600_000
    return {
      operation: meeting?.id ?? randomUUID(), revision: meeting?.version,
      fixed, title: meeting?.titel ?? title, duration: String(meeting?.dauer ?? 45),
      place: meeting?.ort.art ?? (video ? 'livekit' : 'adresse'),
      location: meeting && meeting.ort.art !== 'livekit' ? meeting.ort.wert : '',
      guests: meeting?.kreis.filter(account => account !== profile.id) ?? suggested, all: false,
      times: choosing ? [''] : meeting?.zeit ? [localTime(meeting.zeit)] : meeting?.zeiten.map(localTime) ?? [localTime(next), nextDay(localTime(next), next)]
    }
  })
  const [draft, setDraft, clear] = useFormDraft(key, initial)
  const memberName = (id: number) => data.konten.find(member => member.konto === id)?.name ?? 'Ehemaliges Mitglied'
  const search = query.trim().toLocaleLowerCase('de')
  const matches = members.filter(member => !draft.guests.includes(member.konto) && member.name.toLocaleLowerCase('de').includes(search)).slice(0, 8)
  const before = meeting?.kreis.filter(id => id !== profile.id) ?? []
  const removed = before.filter(id => !draft.guests.includes(id))
  const times = (draft.fixed ? draft.times.slice(0, 1) : draft.times).map((text, i) => parseTime(text, draft.fixed ? meeting?.zeit : meeting?.zeiten[i]))
  const lost = !meeting || draft.fixed ? 0 : meeting.zeiten.reduce((sum, time, index) =>
    sum + (times.includes(time) ? 0 : meeting.kreis.filter(id => meeting.antworten[id]?.[index]).length), 0)
  const stale = meeting && draft.revision !== meeting.version
  const input = { draft, members, profile, meeting, source }
  const plan = planEvent({ ...input, now })
  function update(fields: Partial<EventDraft>) {
    if (!busy) setDraft({ ...draft, ...fields })
  }
  function select(ids: number[], all = false) {
    setQuery('')
    update({ guests: ids, all })
  }
  function preselect(value: string) {
    if (value === 'all') return select(members.map(member => member.konto), true)
    if (value === 'involved') return select(suggested)
    const team = data.teams.find(team => team.id === value)
    select(members.filter(member => team?.mitglieder.includes(member.name)).map(member => member.konto))
  }
  function check() {
    if (search) return showError('Wähle einen Namen aus oder leere das Suchfeld.')
    if (plan.error) return showError(plan.error)
    setDraft(draft)
    setReview(true)
  }
  async function save() {
    const { command, error } = plan
    if (!command) return showError(error)
    const result = await submit<Meeting>(meeting ? '/api/termine/' + meeting.id : '/api/termine', {
      method: meeting ? 'PUT' : 'POST', json: command
    })
    if (!result) {
      refresh?.()
      return setReview(false)
    }
    clear()
    saved(result)
  }
  if (!available && !meeting) return <><T>Dieser Beitrag ist nicht mehr verfügbar.</T><Button label="Zurück" onPress={close} /></>
  if (review && !plan.error) return (
    <Review confirm={meeting ? 'Änderung bestätigen' : draft.fixed ? 'Termin anlegen' : 'Terminfindung starten'}
      busy={busy} onCancel={() => setReview(false)} onConfirm={save}>
      <T variant="heading" role="heading">{draft.title.trim()} · {draft.duration} Min.</T>
      <T>{draft.fixed ? 'Fester Termin' : 'Terminfindung'} · {draft.place === 'livekit' ? 'MITTE Video' : draft.location.trim()}</T>
      {times.toSorted((a, b) => a - b).map(time => <T key={time}>{eventTime(time)}</T>)}
      <T>Organisation · {profile.name}</T>
      <T>Gäste · {draft.guests.map(memberName).join(', ') || 'Nur du'}</T>
      {!!removed.length && <T color={colors.warning}>Entfernt · {removed.map(memberName).join(', ')}</T>}
      {!!lost && <T color={colors.warning}>Für die geänderten oder entfernten Zeiten entfallen {lost} Antworten.</T>}
      {meeting && draft.fixed && times[0] !== meeting.zeit && <T>Alle Gäste können für den festen Termin neu zu- oder absagen.</T>}
      <T>Nur Eingeladene sehen Namen, E-Mail-Adressen und Antworten. {deliveryNotice(profile)}</T>
    </Review>
  )

  return (
    <>
      {!meeting && (
        <>
          <View role="tablist" accessibilityLabel="Art des Termins" style={styles.modes}>
            {modeOptions.map(mode => {
              const active = draft.fixed === (mode.value === 'fixed')
              return (
                <Pressable key={mode.value} role="tab" aria-selected={active} disabled={busy}
                  onPress={() => update({ fixed: mode.value === 'fixed' })}
                  style={[styles.mode, { minHeight: target }, active && styles.active, active && !compact && styles.shadow]}>
                  <Text style={[styles.option, { fontSize: type.action }, active && styles.chosen]}>{mode.label}</Text>
                </Pressable>
              )
            })}
          </View>
          <Field label="Titel" value={draft.title} maxLength={160} placeholder="Worum geht es?" onChangeText={title => update({ title })} />
        </>
      )}
      <T variant="small" muted>Zeitzone · {Intl.DateTimeFormat().resolvedOptions().timeZone}</T>
      {choosing ? (
        <Choice label="Wähle eine Zeit" options={[{ value: '', label: 'Bitte auswählen' }, ...meeting.zeiten.filter(time => time > now).map(time => {
          const index = meeting.zeiten.indexOf(time)
          const count = (choice: string) => meeting.kreis.filter(id => meeting.antworten[id]?.[index] === choice).length
          return { value: localTime(time), label: eventTime(time) + ' · ' + count('ja') + ' Ja, ' + count('vielleicht') + ' vielleicht' }
        })]} value={draft.times[0]!} onChange={time => update({ times: [time] })} />
      ) : (
        <>
          {draft.times.map((time, index) => {
            if (draft.fixed && index > 0) return null
            const locked = !draft.fixed && !!meeting?.zeiten.some(original => original <= now && localTime(original) === time)
            return (
              <View key={index} style={styles.row}>
                <DateField label={draft.fixed ? 'Beginn' : 'Terminvorschlag ' + (index + 1)} time value={time} disabled={locked}
                  onChange={value => update({ times: draft.times.map((old, i) => index === i ? value : old) })} />
                {!draft.fixed && !locked && draft.times.length > 1 && <IconButton label={'Vorschlag ' + (index + 1) + ' entfernen'} icon="close"
                  onPress={() => update({ times: draft.times.filter((_, i) => index !== i) })} />}
              </View>
            )
          })}
          {!draft.fixed && draft.times.length < 12 && <Button variant="plain" icon="add" label="Weitere Zeit" onPress={() => update({
            times: [...draft.times, nextDay(draft.times.at(-1)!, now)]
          })} />}
        </>
      )}
      {(!meeting || draft.fixed) && (
        <>
          <View style={styles.fields}>
            {!meeting && <View style={styles.duration}>
              <Field label="Dauer (Min.)" keyboardType="number-pad" value={draft.duration} onChangeText={duration => update({ duration })} />
            </View>}
            <View style={styles.where}>
              <Choice label="Ort" options={locations.filter(entry => video || entry.value !== 'livekit')} value={draft.place}
                onChange={place => update({ place: place as Place['art'], location: '' })} />
            </View>
          </View>
          {draft.place !== 'livekit' && <Field label={draft.place === 'link' ? 'Videolink mit https://' : 'Adresse'} value={draft.location}
            maxLength={draft.place === 'link' ? 1000 : 160} autoCapitalize="none" onChangeText={location => update({ location })} />}
        </>
      )}
      <View style={styles.spread}>
        <T variant="heading" role="heading">Gäste · {draft.guests.length}</T>
        <PrivateBadge />
      </View>
      {chat ? <T muted>Du kannst nur Personen aus diesem Gespräch einladen.</T> : (
        <Choice label="Gäste vorauswählen" value={draft.all ? 'all' : ''} onChange={preselect} options={[
          { value: '', label: 'Einzelne Mitglieder' },
          ...(suggested.length ? [{ value: 'involved', label: 'Beteiligte aus dem Beitrag' }] : []),
          ...data.teams.map(team => ({ value: team.id, label: 'Team ' + team.name })),
          ...(profile.verwaltung ? [{ value: 'all', label: 'Alle Mitglieder' }] : [])
        ]} />
      )}
      {draft.guests.length > 0 && <View style={styles.row}>
        {draft.guests.map(id => {
          const name = memberName(id)
          return (
            <Pressable key={id} accessibilityRole="button" disabled={busy} accessibilityLabel={name + ' entfernen'}
              onPress={() => select(draft.guests.filter(guest => guest !== id))} style={[styles.chip, { minHeight: target }]}>
              <Avatar morning name={name} size={compact ? desktopLayout.avatar : 24} />
              <Text numberOfLines={1} style={[styles.guest, { fontSize: type.meta }]}>{name}</Text>
              <MorningIcon name="close" size={13} color={morning.muted} />
            </Pressable>
          )
        })}
        {draft.guests.length > 1 && <Button variant="plain" label="Auswahl leeren" onPress={() => select([])} />}
      </View>}
      <Field label="Mitglied suchen" placeholder="Mitglied suchen" autoCorrect={false} value={query} onChangeText={setQuery} />
      {search && <View>{matches.map(member => <Row key={member.konto} title={member.name} subtitle={member.ort}
        leading={<Avatar morning name={member.name} size={compact ? desktopLayout.avatar : 30} />} onPress={() => select([...draft.guests, member.konto])} />)}
        {!matches.length && <T muted>Keine weiteren Treffer.</T>}</View>}
      {stale && (
        <Anchor active>
          <T>Der Termin wurde inzwischen geändert. Vergleiche den aktuellen Stand mit deinem Entwurf.</T>
          <T>{meeting.kreis.map(memberName).join(', ')} · {(meeting.zeit ? [meeting.zeit] : meeting.zeiten).map(eventTime).join(', ')}</T>
          <Button variant="secondary" label="Entwurf auf neuen Stand übertragen" onPress={() => { update({ revision: meeting.version }); setReview(false) }} />
        </Anchor>
      )}
      <T variant="small" muted>Nur Eingeladene sehen den Termin und die Antworten.</T>
      {plan.error && <T muted>{plan.error}</T>}
      <View style={styles.spread}>
        <Button label="Entwurf behalten und schließen" variant="plain" onPress={close} />
        <Button label="Termin prüfen" disabled={!!plan.error} onPress={check} />
      </View>
      <View style={styles.row}><Button label="Entwurf verwerfen" variant="plain" onPress={() => { clear(); close() }} /></View>
    </>
  )
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' },
  spread: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between', alignItems: 'center' },
  modes: { flexDirection: 'row', padding: 3, borderRadius: 25, backgroundColor: morning.sidebar },
  mode: { flex: 1, borderRadius: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  active: { backgroundColor: morning.card },
  shadow: { boxShadow: '0px 1px 5px #34241418' },
  option: { ...geist(), color: morning.muted },
  chosen: { ...geist(615), color: morning.text },
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  duration: { flexBasis: 105, flexGrow: 1 },
  where: { flexBasis: 175, flexGrow: 3 },
  chip: { flexDirection: 'row', alignItems: 'center', maxWidth: '100%', backgroundColor: morning.sidebar,
    paddingHorizontal: 8, borderRadius: 22, gap: 6 },
  guest: { ...geist(525), color: morning.text, flexShrink: 1 }
})
