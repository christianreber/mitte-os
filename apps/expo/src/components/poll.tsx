import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { request, writeError } from '@/data/http'
import { useNow } from '@/data/use-now'
import { useWorkspace } from '@/data/workspace'
import { dateTime } from '@/domain/time'
import type { Poll } from '@/domain/types'
import { geist, morning, useMorning } from '@/theme/morning'
import { radius, spacing } from '@/theme/tokens'

import { Button } from './button'
import { tapFeedback } from './haptics'
import { MorningIcon } from './morning-icon'
import { showError } from './notice'
import { T } from './text'

type PollResult = {
  eigene: number[]
  teilnahmen: number
  beendet: boolean
  ergebnis: { anzahl: number; personen?: ({ konto: number; name: string } | null)[] }[]
}

/** `path` is the poll address, for example `<id>` or `aufgaben/<id>/2`. */
export function PollCard({ poll, path, closed }: { poll: Poll; path: string; closed: boolean }) {
  const { target, phone, compact } = useMorning()
  const { profile } = useWorkspace()
  const [result, setResult] = useState<PollResult | null>(null)
  const [failed, setFailed] = useState(false)
  const [version, reload] = useState(0)
  const now = useNow()
  const expired = !!poll.frist && poll.frist <= now
  const [choice, setChoice] = useState<number[] | null>(null)
  const [mode, setMode] = useState<'auto' | 'vote' | 'result'>('auto')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    request(`/api/umfragen/${path}`, { account: profile.id, signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Poll unavailable')
        const fresh = await response.json() as PollResult
        if (!controller.signal.aborted) {
          setResult(fresh)
          setFailed(false)
        }
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
    return () => controller.abort()
  }, [path, profile.id, version, closed, expired])

  const ended = closed || expired || !!result?.beendet
  const showsResult = ended || mode === 'result' || (mode === 'auto' && !!result?.eigene.length)
  const selected = choice ?? result?.eigene ?? []

  async function submit(next: number[]) {
    if (!result || busy || ended || failed) return
    setBusy(true)
    try {
      const response = await request(`/api/umfragen/${path}`, {
        method: 'PUT', account: profile.id, json: { auswahl: next, vorher: result.eigene }
      })
      if (response.status === 409) {
        setChoice(null)
        setMode('auto')
        reload(value => value + 1)
        return showError('Die Abstimmung wurde inzwischen geändert oder beendet. Prüfe den aktuellen Stand.')
      }
      if (!response.ok) return showError(writeError(response))
      setResult(await response.json() as PollResult)
      setChoice(null)
      setMode('auto')
    } catch {
      showError('Keine Bestätigung erhalten. Prüfe deine Verbindung und versuche es erneut.')
    } finally {
      setBusy(false)
    }
  }
  function toggle(index: number) {
    tapFeedback()
    if (!poll.mehrfach) return setChoice([index])
    setChoice(selected.includes(index) ? selected.filter(other => other !== index) : [...selected, index].sort((a, b) => a - b))
  }
  const count = result?.teilnahmen ?? 0
  return (
    <View style={[styles.card, (compact || phone) && styles.narrow]}>
      <View style={styles.head}>
        <MorningIcon name="poll" size={18} color={morning.accent} />
        <T variant="label" style={styles.title}>{poll.zentral ? 'Abstimmung' : poll.titel || 'Umfrage'}</T>
        {!!result && <T variant="small" muted style={styles.count}>
          {!count ? 'Noch keine Stimmen' : count === 1 ? '1 Person hat abgestimmt' : `${count} Personen haben abgestimmt`}{ended ? ' · Beendet' : ''}
        </T>}
      </View>
      {failed && <Button variant="plain" label="Umfrage erneut laden" onPress={() => reload(value => value + 1)} />}
      {!result ? <T variant="small" muted>{failed ? 'Die Umfrage konnte nicht geladen werden.' : 'Umfrage wird geladen …'}</T> : (
        <>
          <View role={poll.mehrfach ? 'group' : 'radiogroup'} style={styles.options}>
            {poll.optionen.map((option, index) => {
              const votes = result.ergebnis[index]?.anzahl ?? 0
              const share = count ? Math.round((votes / count) * 100) : 0
              const names = !poll.ohneNamen && result.ergebnis[index]?.personen?.map(person => person?.name ?? 'Ehemaliges Mitglied').join(', ')
              if (showsResult) {
                const own = result.eigene.includes(index)
                return (
                  <View key={index} style={styles.result}>
                    <View style={[styles.bar, own && styles.chosenBar, { width: `${share}%` }]} />
                    <View style={styles.resultLine}>
                      <View style={[styles.mark, poll.mehrfach && styles.square, own && styles.markActive]}>
                        {own && <MorningIcon name="check" size={12} color={morning.white} />}
                      </View>
                      <T style={styles.flex} accessibilityLabel={own ? option + ', ausgewählt' : option}>{option}</T>
                      <T variant="small" muted>{votes} · {share} %</T>
                    </View>
                    {!!names && <T variant="small" muted>{names}</T>}
                  </View>
                )
              }
              const active = selected.includes(index)
              return (
                <Pressable
                  key={index} role={poll.mehrfach ? 'checkbox' : 'radio'} aria-checked={active} aria-label={option}
                  disabled={busy || failed} onPress={() => toggle(index)} style={[styles.option, { minHeight: target }, active && styles.optionActive]}
                >
                  <View style={[styles.mark, poll.mehrfach && styles.square, active && styles.markActive]}>
                    {active && <MorningIcon name="check" size={12} color={morning.white} />}
                  </View>
                  <T style={styles.flex}>{option}</T>
                </Pressable>
              )
            })}
          </View>
          <View style={styles.foot}>
            <T variant="small" muted style={styles.rules}>
              {poll.mehrfach ? 'Mehrfachauswahl' : 'Eine Antwort'} · {poll.ohneNamen ? 'Ergebnis ohne Namen' : 'Dein Name ist im Ergebnis sichtbar'}
              {poll.frist ? ` · Bis ${dateTime(poll.frist)} Uhr` : ''}
            </T>
            {!ended && (showsResult
              ? <Button variant="secondary" label={result.eigene.length ? 'Auswahl ändern' : 'Zur Umfrage'} onPress={() => setMode('vote')} />
              : (
                <>
                  <Button variant="plain" label="Ergebnis ansehen" onPress={() => setMode('result')} />
                  {result.eigene.length > 0 && <Button variant="plain" label="Zurückziehen" disabled={busy} onPress={() => { void submit([]) }} />}
                  <Button label={result.eigene.length ? 'Speichern' : 'Abstimmen'} busy={busy} disabled={!selected.length || failed} onPress={() => { void submit(selected) }} />
                </>
              ))}
          </View>
        </>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { backgroundColor: morning.card, borderRadius: radius.lg, borderWidth: 1, borderColor: morning.line, padding: spacing.lg, gap: spacing.sm },
  narrow: { padding: spacing.md },
  title: { ...geist(525), flex: 1, minWidth: 0 },
  count: { maxWidth: '46%', textAlign: 'right' },
  rules: { flexGrow: 1, flexShrink: 1, flexBasis: 185 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  options: { gap: spacing.xs },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: morning.line },
  optionActive: { borderColor: morning.accent, backgroundColor: morning.selected },
  mark: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: morning.muted, alignItems: 'center', justifyContent: 'center' },
  square: { borderRadius: 5 },
  markActive: { backgroundColor: morning.accent, borderColor: morning.accent },
  result: { paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: morning.background, overflow: 'hidden' },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: radius.md, backgroundColor: morning.sidebar },
  chosenBar: { backgroundColor: morning.selected },
  resultLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1, minWidth: 0 },
  foot: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs }
})
