import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Button } from '@/components/button'
import { GuestStack } from '@/components/meeting'
import { showNotice } from '@/components/notice'
import { LoadingState, openServicePage, Review } from '@/components/private-page'
import { RecordingPlayer } from '@/components/recording-player'
import { ReportButton } from '@/components/report-button'
import { T } from '@/components/text'
import { useMeetingResource, useMeetingWrite } from '@/data/use-meetings'
import { eventTime } from '@/domain/events'
import { morning, useMorning } from '@/theme/morning'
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

export function EventRecordings({ eventId, accounts }: { eventId: string; accounts: number[] }) {
  const { duo } = useMorning()
  const path = `/api/termine/${eventId}/aufnahme` as const
  const { value, error, reload, replace } = useMeetingResource<Recordings>(path)
  const { busy, submit } = useMeetingWrite()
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
    <View style={styles.section}>
      <T variant="heading" role="heading">Aufnahmen</T>
      {value.aktiv && <T role="status">{status[value.aktiv.status]}</T>}
      {value.aufnahmen.map(item => {
        const label = 'Aufnahme vom ' + eventTime(item.beginn)
        const source = `${path}/${item.id}.mp4` as const
        const seconds = item.dauer === null ? null : Math.max(1, Math.round(item.dauer))
        const size = !!item.groesse && (item.groesse / 1e6).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' MB'
        const summary = [
          status[item.status], item.abspielbar && 'MP4',
          seconds && seconds >= 60 && Math.floor(seconds / 60) + ' Min.',
          seconds && seconds % 60 !== 0 && seconds % 60 + ' Sek.', size
        ].filter(Boolean).join(' · ')
        return (
          <View key={item.id} style={[styles.item, duo && item.abspielbar && styles.wide]}>
            {item.abspielbar && <View style={[styles.player, duo && styles.movie]}>
              <RecordingPlayer source={source} label={label} />
            </View>}
            <View style={[styles.details, duo && styles.side]}>
              <View style={styles.row}>
                <View style={styles.description}>
                  <T variant="label">{label}</T>
                  {!!summary && <T variant="small" muted>{summary}</T>}
                </View>
                {item.abspielbar && <Button label="Herunterladen" icon="down" onPress={() => openServicePage(`${source}?download=1`)} />}
              </View>
              {item.abspielbar && <View style={styles.row}>
                <GuestStack accounts={accounts} />
                <T style={styles.description} variant="small" muted>Nur Eingeladene können die Aufnahme ansehen und herunterladen.</T>
              </View>}
              <View style={styles.row}>
                {item.abspielbar && <ReportButton section="aufnahmen" id={item.id} revision={0} />}
                {item.loeschbar && deleting !== item.id &&
                  <Button label="Aufnahme löschen" variant="plain" disabled={busy} onPress={() => setDeleting(item.id)} />}
              </View>
              {item.loeschbar && deleting === item.id && (
                <Review confirm="Für alle löschen" busy={busy} onCancel={() => setDeleting(undefined)} onConfirm={() => remove(item.id)}>
                  <T>Das Video wird für alle aus MITTE gelöscht. Bereits heruntergeladene Kopien bleiben erhalten.</T>
                </Review>
              )}
            </View>
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: spacing.md },
  item: { gap: spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: morning.line, paddingBottom: 12 },
  wide: { flexDirection: 'row', alignItems: 'flex-start' },
  player: { overflow: 'hidden', borderRadius: 14 },
  movie: { flex: 1.5, minWidth: 0 },
  side: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  details: { gap: 12 },
  description: { flexGrow: 1, flexShrink: 1, flexBasis: 146, minWidth: 0, gap: 3 }
})
