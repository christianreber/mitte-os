import { router } from 'expo-router'
import type { Href } from 'expo-router'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { Avatar } from '@/components/avatar'
import { BotBadge } from '@/components/bot-badge'
import { Button } from '@/components/button'
import { DiscussionRow } from '@/components/discussion-row'
import { Karma } from '@/components/karma'
import { Section } from '@/components/list'
import { Markdown } from '@/components/markdown'
import { Page } from '@/components/page'
import { TaskRow } from '@/components/task-row'
import { T } from '@/components/text'
import { useBots } from '@/data/use-bots'
import { useWorkspace } from '@/data/workspace'
import { directSlug } from '@/domain/conversations'
import { filterDiscussions } from '@/domain/discussions'
import { karmaByName, pullRequestShare } from '@/domain/karma'
import { filterTasks } from '@/domain/tasks'
import type { Member } from '@/domain/types'
import { colors, radius, spacing } from '@/theme/tokens'

import { MissingScreen } from './missing'

function Facts({ facts }: { facts: [string, ReactNode][] }) {
  return (
    <View style={styles.facts}>
      {facts.map(([name, value]) => (
        <View key={name} style={styles.fact}>
          <T variant="small" muted style={styles.name}>{name}</T>
          {typeof value === 'string' ? <T style={styles.value}>{value}</T> : <View style={styles.value}>{value}</View>}
        </View>
      ))}
    </View>
  )
}

function MemberFacts({ member }: { member: Member }) {
  const { data } = useWorkspace()
  const share = pullRequestShare(member)
  return (
    <Facts facts={[['Karma', (
      <View key="karma" style={styles.karma}>
        <Karma points={karmaByName(data.fragen, data.konten).get(member.name) ?? 0} />
        {!!share && <T variant="small" muted style={styles.share}>{share}</T>}
      </View>
    )]]} />
  )
}

/** Explains what a bot does with the texts before anybody mentions it. */
function BotDetails({ bot }: { bot: Member }) {
  const { ready } = useBots()
  return <Facts facts={[
    ['Rolle', 'Bot'],
    ['Daten', 'In Gruppengesprächen und Diskussionen: Sobald jemand den Bot erwähnt, gehen der gesamte Verlauf dieses Gesprächs oder dieser Diskussion und alle neuen Beiträge darin an Devin. Andere Gespräche und Diskussionen gehören nicht dazu.'],
    ['Stand', ready?.includes(bot.konto) ?? true ? 'Eingerichtet' : 'Noch nicht eingerichtet']
  ]} />
}

export function MemberDetailScreen({ id }: { id: string }) {
  const { data, profile } = useWorkspace()
  const member = data.konten.find(entry => String(entry.konto) === id)
  if (!member) return <MissingScreen text="Dieses Mitglied gibt es nicht mehr." />
  const tasks = filterTasks(data.aufgaben, 'mine', member.name).slice(0, 5)
  const discussions = filterDiscussions(data.fragen, 'mine', member.name).slice(0, 5)
  return (
    <Page title={member.name}>
      <View style={styles.head}>
        <Avatar name={member.name} size={84} />
        {!!member.bot && <BotBadge />}
        {!!member.ort && <T muted>{member.ort}</T>}
        {!member.bot && member.konto !== profile.id && member.status === 'aktiv' && (
          <Button label="Nachricht schreiben" icon="messages" onPress={() => router.push(`/messages/${encodeURIComponent(directSlug(member.name))}` as Href)} />
        )}
      </View>
      {!!member.beitrag && <Markdown content={member.beitrag} />}
      {member.bot ? <BotDetails bot={member} /> : <MemberFacts member={member} />}
      {tasks.length > 0 && <Section title="Offene Aufgaben">{tasks.map(task => <TaskRow key={task.id} task={task} />)}</Section>}
      {discussions.length > 0 && <Section title="Diskussionen">{discussions.map(entry => <DiscussionRow key={entry.id} discussion={entry} />)}</Section>}
    </Page>
  )
}
const styles = StyleSheet.create({
  head: { alignItems: 'center', gap: spacing.md },
  facts: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: spacing.lg, gap: spacing.md },
  fact: { flexDirection: 'row', gap: spacing.md },
  name: { width: 64, paddingTop: 2 },
  value: { flex: 1, minWidth: 0 },
  karma: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.sm, paddingTop: 2 },
  share: { flexShrink: 1 }
})
