import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { request, writeError } from '@/data/http'
import { useNow } from '@/data/use-now'
import { useWorkspace } from '@/data/workspace'
import { dateTime } from '@/domain/time'
import type { Poll } from '@/domain/types'
import { colors, radius, spacing, useDensity } from '@/theme/tokens'

import { Button } from './button'
import { tapFeedback } from './haptics'
import { Icon } from './icon'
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
  const { touchTarget } = useDensity()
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
    <View style={styles.card}>
      <View style={styles.head}>
        <Icon name="poll" size={18} color={colors.accent} />
        <T variant="heading">{poll.zentral ? 'Abstimmung' : poll.titel || 'Umfrage'}</T>
      </View>
      <T variant="small" muted>
        {poll.mehrfach ? 'Mehrfachauswahl' : 'Eine Antwort'} · {poll.ohneNamen ? 'Ergebnis ohne Namen' : 'Dein Name ist im Ergebnis sichtbar'}
        {poll.frist ? ` · Bis ${dateTime(poll.frist)} Uhr` : ''}
      </T>
      {failed && <Button variant="plain" label="Umfrage erneut laden" onPress={() => reload(value => value + 1)} />}
      {!result ? <T variant="small" muted>{failed ? 'Die Umfrage konnte nicht geladen werden.' : 'Umfrage wird geladen …'}</T> : (
        <>
          <View role={poll.mehrfach ? 'group' : 'radiogroup'} style={styles.options}>
            {poll.optionen.map((option, index) => {
              const votes = result.ergebnis[index]?.anzahl ?? 0
              const share = count ? Math.round((votes / count) * 100) : 0
              const names = result.ergebnis[index]?.personen?.map(person => person?.name ?? 'Ehemaliges Mitglied').join(', ')
              if (showsResult) {
                return (
                  <View key={index} style={styles.result}>
                    <View style={[styles.bar, { width: `${share}%` }]} />
                    <View style={styles.resultLine}>
                      <T style={styles.flex}>{option}{result.eigene.includes(index) ? '  ✓' : ''}</T>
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
                  disabled={busy || failed} onPress={() => toggle(index)} style={[styles.option, { minHeight: touchTarget + 4 }, active && styles.optionActive]}
                >
                  <View style={[styles.mark, poll.mehrfach && styles.square, active && styles.markActive]}>
                    {active && <Icon name="check" size={12} color={colors.onAccent} />}
                  </View>
                  <T style={styles.flex}>{option}</T>
                </Pressable>
              )
            })}
          </View>
          <View style={styles.foot}>
            <T variant="small" muted style={styles.flex}>
              {!count ? 'Noch keine Stimmen' : count === 1 ? '1 Person hat abgestimmt' : `${count} Personen haben abgestimmt`}{ended ? ' · Beendet' : ''}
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
  card: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: spacing.lg, gap: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  options: { gap: spacing.sm, marginTop: spacing.xs },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line },
  optionActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  mark: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: colors.textMuted, alignItems: 'center', justifyContent: 'center' },
  square: { borderRadius: 5 },
  markActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  result: { padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.muted, overflow: 'hidden' },
  bar: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: colors.accentSoft },
  resultLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  foot: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs }
})
