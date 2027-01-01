import { Link, router, useLocalSearchParams } from 'expo-router'
import { Pressable, StyleSheet, View } from 'react-native'

import { Avatar } from '@/components/avatar'
import { Chips, Empty, Row } from '@/components/list'
import { MorningIcon } from '@/components/morning-icon'
import { ListPage } from '@/components/page'
import { T } from '@/components/text'
import { useNow } from '@/data/use-now'
import { useWorkspace } from '@/data/workspace'
import { decisions } from '@/domain/discussion-workflow'
import { decisionOf } from '@/domain/discussions'
import { ballots, endsAt } from '@/domain/polls'
import { projectById } from '@/domain/project-index'
import { clock, dateTime, dayKey, fullDate } from '@/domain/time'
import type { Discussion } from '@/domain/types'
import { geist, morning, useMorning } from '@/theme/morning'
import { spacing } from '@/theme/tokens'

import { TopicFilter } from './discussions'

const pages = [
  { label: 'Aktiv', value: '/polls' },
  { label: 'Beendet', value: '/polls/ended' },
  { label: 'Entscheidungen', value: '/decisions' }
] as const

function BallotRow({ item, project, ended, now }: { item: Discussion; project: string; ended: boolean; now: number }) {
  const { phone, compact } = useMorning()
  const deadline = endsAt(item)
  const today = !ended && dayKey(deadline) === dayKey(now)
  const end = today ? 'Bis heute, ' + clock(deadline) : (ended ? 'Beendet am ' : 'Bis ') + dateTime(deadline)
  const names = item.umfrage?.ohneNamen ? 'Namen ausgeblendet' : 'Namen sichtbar'
  const icon = <MorningIcon name="poll" size={compact ? 16 : phone ? 14 : 18} color={today ? morning.accent : morning.muted} />
  const time = <T variant="small" color={today ? morning.accent : morning.muted} style={styles.time}>{end} Uhr</T>
  const next = <MorningIcon name="next" size={14} color={morning.muted} />
  if (compact || !phone) return (
    <Row title={item.titel} subtitle={project + ' · ' + names} href={`/question/${item.id}`}
      leading={compact ? icon : <View style={[styles.icon, today && styles.today]}>{icon}</View>}
      trailing={<View style={[styles.line, compact && styles.deadline]}>{time}{next}</View>} />
  )
  return (
    <Link href={`/question/${item.id}`} asChild>
      <Pressable accessibilityRole="link" style={styles.mobile}>
        <View style={styles.line}>
          <Avatar morning name={item.person} size={24} />
          <T variant="small" muted numberOfLines={1} style={styles.flex}>{project}</T>
          {time}
        </View>
        <View style={styles.line}>
          <T style={styles.title} numberOfLines={3}>{item.titel}</T>
          {next}
        </View>
        <View style={styles.line}>{icon}<T variant="small" muted>{names}</T></View>
      </Pressable>
    </Link>
  )
}

export function Ballots({ page }: { page: typeof pages[number]['value'] }) {
  const { data } = useWorkspace()
  const { topic = '' } = useLocalSearchParams<{ topic?: string }>()
  const now = useNow()
  const resolved = page === '/decisions'
  const ended = page === '/polls/ended'
  const entries = resolved ? decisions(data.fragen, topic) : ballots(data.fragen, ended, now)
  return (
    <ListPage title={resolved ? 'Entscheidungen' : 'Abstimmungen'} large data={entries} keyOf={item => item.id}
      actions={[{ label: 'Neue Abstimmung', icon: 'add', onPress: () => router.push({ pathname: '/question/new', params: { poll: '1', project: topic } }) }]}
      top={<View style={styles.filters}>
        <Chips label="Abstimmungen filtern" options={[...pages]} value={page} onChange={target => router.replace(target)} />
        {resolved ? <TopicFilter label="Thema" path="/decisions" topic={topic} />
          : <T muted>Hier sammeln wir Meinungsbilder. Entscheidungen halten wir gesondert fest.</T>}
      </View>}
      empty={<Empty icon={resolved ? 'decision' : 'poll'} text={resolved ? 'Noch keine Entscheidungen.' : 'Hier gibt es gerade keine Abstimmungen.'} />}
      renderItem={({ item }) => {
        const project = projectById(data.projekte, item.projekt)?.titel ?? 'Allgemein'
        if (resolved) {
          const decision = decisionOf(item)!
          return <Row title={decision.ergebnis!} subtitle={project + ' · ' + fullDate(decision.zeit)}
            href={`/decision/${item.id}`} leading={<View style={styles.icon}><MorningIcon name="check" color={morning.green} /></View>} />
        }
        return <BallotRow item={item} project={project} ended={ended} now={now} />
      }}
    />
  )
}
const styles = StyleSheet.create({
  filters: { gap: spacing.md, paddingBottom: spacing.md },
  flex: { flex: 1, minWidth: 0 },
  title: { ...geist(525), flex: 1, minWidth: 0 },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  mobile: { paddingVertical: spacing.lg, gap: spacing.sm, borderBottomWidth: 1, borderBottomColor: morning.line },
  icon: { backgroundColor: morning.sidebar, width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  today: { backgroundColor: morning.selected },
  deadline: { maxWidth: '42%' },
  time: { flexShrink: 1, textAlign: 'right', fontVariant: ['tabular-nums'] }
})
