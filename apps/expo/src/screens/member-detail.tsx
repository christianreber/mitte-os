import { router, type Href } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Avatar } from '@/components/avatar'
import { Button } from '@/components/button'
import { DiscussionRow } from '@/components/discussion-row'
import { Row, Section } from '@/components/list'
import { Markdown } from '@/components/markdown'
import { useKarma } from '@/components/member-directory'
import { MorningIcon } from '@/components/morning-icon'
import { showError } from '@/components/notice'
import { Page } from '@/components/page'
import { ReportButton } from '@/components/report-button'
import { TaskRow } from '@/components/task-row'
import { T } from '@/components/text'
import { useOnline } from '@/data/presence'
import { startCall } from '@/data/start-call'
import { useWorkspace } from '@/data/workspace'
import { directSlug } from '@/domain/conversations'
import { restricted } from '@/domain/discussion-workflow'
import { filterDiscussions, scoreText } from '@/domain/discussions'
import { contactLabels } from '@/domain/profile'
import { filterTasks } from '@/domain/tasks'
import { morning, useMorning } from '@/theme/morning'
import { isWeb, spacing } from '@/theme/tokens'

import { MissingScreen } from './missing'

export function MemberDetailScreen({ id }: { id: string }) {
  const { data, profile } = useWorkspace()
  const karma = useKarma()
  const online = useOnline()
  const { phone, compact } = useMorning()
  const [calling, setCalling] = useState(false)
  const member = data.konten.find(entry => String(entry.konto) === id)
  if (!member) return <MissingScreen text="Dieses Mitglied gibt es nicht mehr." />
  const report = profile.meldeprofile?.[member.konto]
  const tasks = filterTasks(data.aufgaben, 'mine', member.name).slice(0, 5)
  const discussions = filterDiscussions(data.fragen, 'mine', member.name).slice(0, 5)
  const introductions = filterDiscussions(data.fragen, 'introductions', member.name)
    .filter(entry => entry.person === member.name && !restricted(entry.id, profile))
  const own = member.konto === profile.id
  const canCall = isWeb && online.includes(member.konto) && (profile.konferenz === 'lokal' || profile.konferenz === 'cloud')
  async function call(recipient: number) {
    if (!canCall || calling) return
    setCalling(true)
    try {
      const error = await startCall(profile.id, recipient)
      if (error) showError(error)
    } finally { setCalling(false) }
  }
  return (
    <Page title={member.name}>
      <View style={styles.head}>
        <Avatar morning name={member.name} size={phone && !compact ? 70 : 76} />
        <View style={styles.details}>
          {!!member.ort && <T muted>{member.ort}</T>}
          <View style={styles.meta}>
            <MorningIcon name="arrowUp" size={14} color={morning.muted} />
            <T variant="small" muted>{scoreText(karma.get(member.name) ?? 0)} Karma</T>
          </View>
        </View>
        {!own && member.status === 'aktiv' && (
          <View style={styles.actions}>
            <Button label="Nachricht schreiben" icon="messages" onPress={() => router.push(`/messages/${encodeURIComponent(directSlug(member.name))}` as Href)} />
            {canCall && <Button label="Anrufen" icon="phone" variant="secondary" busy={calling} onPress={() => call(member.konto)} />}
          </View>
        )}
      </View>
      {!!member.beitrag && <View style={styles.contribution}>
        <T variant="heading" role="heading" aria-level={2}>So helfe ich mit</T>
        <Markdown content={member.beitrag} />
      </View>}
      {report && <ReportButton section="profil" id={report[0]} revision={report[1]} author={member.name} />}
      <View>
        {own && <Row title="Mein Profil bearbeiten" leading={<MorningIcon name="settings" />} href="/account/profile" />}
        {data.teams.filter(entry => entry.mitglieder.includes(member.name)).map(entry =>
          <Row key={entry.id} title={entry.name} subtitle="Team" leading={<MorningIcon name="members" />} href={'/team/' + entry.id} />)}
        {introductions.map(entry => <Row key={entry.id} title={entry.titel} subtitle="Vorstellung"
          leading={<MorningIcon name="discussions" />} href={`/question/${entry.id}`} />)}
        <Row title="Diskussionen" subtitle={'Von ' + member.name + ' erstellt'} href={`/questions/created/${id}`}
          leading={<MorningIcon name="discussions" />} />
        <Row title="Aufgaben" subtitle={'Von ' + member.name + ' erstellt'} href={`/tasks/created/${id}`}
          leading={<MorningIcon name="tasks" />} />
        {Object.entries(contactLabels).map(([key, label]) => member.kontakt?.[key]
          ? <View key={key} style={styles.contact}>
            <T variant="small" muted>{label}</T>
            <T selectable>{member.kontakt[key]}</T>
          </View> : null)}
      </View>
      {tasks.length > 0 && <Section title="Offene Aufgaben">{tasks.map(task => <TaskRow key={task.id} task={task} />)}</Section>}
      {discussions.length > 0 && <Section title="Diskussionen">{discussions.map(entry => <DiscussionRow key={entry.id} discussion={entry} />)}</Section>}
    </Page>
  )
}
const styles = StyleSheet.create({
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md },
  details: { flexGrow: 1, flexShrink: 1, flexBasis: 140, gap: spacing.xs },
  meta: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  actions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  contribution: { gap: spacing.sm, paddingVertical: spacing.sm },
  contact: { gap: spacing.xs, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: morning.line }
})
