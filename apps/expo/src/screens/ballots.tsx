import { router, useLocalSearchParams } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import { Icon } from '@/components/icon'
import { Chips, Empty, Row } from '@/components/list'
import { ListPage } from '@/components/page'
import { T } from '@/components/text'
import { useNow } from '@/data/use-now'
import { useWorkspace } from '@/data/workspace'
import { decisions } from '@/domain/discussion-workflow'
import { decisionOf } from '@/domain/discussions'
import { ballots, endsAt } from '@/domain/polls'
import { dateTime, fullDate } from '@/domain/time'
import { spacing } from '@/theme/tokens'

import { TopicFilter } from './discussions'

const pages = [
  { label: 'Aktiv', value: '/polls' },
  { label: 'Beendet', value: '/polls/ended' },
  { label: 'Entscheidungen', value: '/decisions' }
] as const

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
          : <T muted>Hier sammeln wir Meinungsbilder für alle Mitglieder. Entscheidungen halten wir gesondert fest.</T>}
      </View>}
      empty={<Empty icon={resolved ? 'decision' : 'poll'} text={resolved ? 'Noch keine Entscheidungen.' : 'Hier gibt es gerade keine Abstimmungen.'} />}
      renderItem={({ item }) => {
        const project = data.projekte.find(entry => entry.id === item.projekt)?.titel ?? 'Allgemein'
        if (resolved) {
          const decision = decisionOf(item)!
          return <Row title={decision.ergebnis!} subtitle={project + ' · ' + fullDate(decision.zeit)}
            href={`/decision/${item.id}`} leading={<Icon name="decision" />} />
        }
        const end = (ended ? 'Beendet am ' : 'Bis ') + dateTime(endsAt(item))
        const names = item.umfrage?.ohneNamen ? 'Namen ausgeblendet' : 'Namen sichtbar'
        return <Row title={item.titel} subtitle={[project, end, names].join(' · ')}
          href={`/question/${item.id}`} leading={<Icon name="poll" />} />
      }}
    />
  )
}
const styles = StyleSheet.create({ filters: { gap: spacing.md, paddingHorizontal: spacing.sm, paddingBottom: spacing.md } })
