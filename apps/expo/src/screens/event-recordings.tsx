import { useState } from 'react'
import { View } from 'react-native'

import { Button } from '@/components/button'
import { showNotice } from '@/components/notice'
import { LoadingState, openServicePage, Review } from '@/components/private-page'
import { RecordingPlayer } from '@/components/recording-player'
import { ReportButton } from '@/components/report-button'
import { T } from '@/components/text'
import { usePrivateResource, usePrivateWrite } from '@/data/private-resource'
import { eventTime } from '@/domain/events'
import { spacing } from '@/theme/tokens'

type Recordings = {
  aktiv?: { status: 'startet' | 'laeuft' | 'stoppt' }
  aufnahmen: {
    id: string; status: 'fertig' | 'pruefung' | 'geloescht' | 'fehlgeschlagen'; beginn: number; dauer: number | null
    groesse?: number; abspielbar?: boolean; loeschbar?: boolean
  }[]
}
const status = {
  startet: 'Die Aufnahme startet …', laeuft: 'Die Aufnahme läuft.', stoppt: 'Die Aufnahme wird verarbeitet …',
  fertig: '', pruefung: 'In Prüfung', geloescht: 'Gelöscht', fehlgeschlagen: 'Fehlgeschlagen'
}

export function EventRecordings({ eventId }: { eventId: string }) {
  const path = `/api/termine/${eventId}/aufnahme` as const
  const { value, error, reload, replace } = usePrivateResource<Recordings>(path, 15_000)
  const { busy, submit } = usePrivateWrite()
  const [deleting, setDeleting] = useState<string>()
  if (error) return <LoadingState error={error} reload={reload} />
  if (!value || (!value.aktiv && !value.aufnahmen.length)) return null

  async function remove(id: string) {
    const next = await submit<Recordings>(path, { method: 'POST', json: { aktion: 'loeschen', aufnahme: id } })
    setDeleting(undefined)
    if (!next) return reload()
    replace(next)
    showNotice('Aufnahme gelöscht.')
  }
  return (
    <>
      <T variant="heading" role="heading">Aufnahmen</T>
      {value.aktiv && <T role="status">{status[value.aktiv.status]}</T>}
      {value.aufnahmen.map(item => {
        const label = 'Aufnahme vom ' + eventTime(item.beginn)
        const source = `${path}/${item.id}.mp4` as const
        return (
          <View key={item.id} style={{ gap: spacing.sm }}>
            <T variant="label">{label}</T>
            <T muted>{[status[item.status], item.dauer !== null && Math.max(1, Math.round(item.dauer / 60)) + ' Min.',
              !!item.groesse && (item.groesse / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' MB'].filter(Boolean).join(' · ')}</T>
            {item.abspielbar && (
              <>
                <RecordingPlayer source={source} label={label} />
                <Button variant="secondary" label="Herunterladen" onPress={() => openServicePage(`${source}?download=1`)} />
                <ReportButton section="aufnahmen" id={item.id} revision={0} />
              </>
            )}
            {item.loeschbar && (deleting === item.id ? (
              <Review confirm="Für alle löschen" busy={busy} onCancel={() => setDeleting(undefined)} onConfirm={() => remove(item.id)}>
                <T>Das Video wird für alle aus MITTE gelöscht. Bereits heruntergeladene Kopien bleiben erhalten.</T>
              </Review>
            ) : <Button label="Aufnahme löschen" variant="plain" disabled={busy} onPress={() => setDeleting(item.id)} />)}
          </View>
        )
      })}
    </>
  )
}
