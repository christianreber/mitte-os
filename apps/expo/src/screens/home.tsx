import { router } from 'expo-router'
import type { Href } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import { Avatar } from '@/components/avatar'
import { IconButton } from '@/components/button'
import { DiscussionRow } from '@/components/discussion-row'
import { Icon } from '@/components/icon'
import { Empty, Row, Section } from '@/components/list'
import { showError } from '@/components/notice'
import { openLink } from '@/components/open-link'
import { Page } from '@/components/page'
import { TaskRow } from '@/components/task-row'
import { savePersonal, useWorkspace } from '@/data/workspace'
import { useNow } from '@/data/use-now'
import { buildConversations, listConversations } from '@/domain/conversations'
import { inbox } from '@/domain/discovery'
import { filterDiscussions } from '@/domain/discussions'
import { plainText } from '@/domain/markdown'
import { noticeSubject } from '@/domain/notifications'
import { filterTasks, groupByStatus } from '@/domain/tasks'

import { EventListPreview } from './events'

export function HomeScreen() {
  const { data, profile } = useWorkspace()
  const notices = inbox(profile, data).slice(0, 5)
  const tasks = groupByStatus(filterTasks(data.aufgaben, 'mine', profile.name)).flatMap(group => group.tasks).slice(0, 4)
  const discussions = filterDiscussions(data.fragen, 'open', profile.name)
  const now = useNow()
  const polls = discussions.filter(entry => entry.umfrage?.zentral && (entry.umfrage.frist ?? 0) > now).slice(0, 3)
  const names = data.konten.filter(member => member.status === 'aktiv').map(member => member.name)
  const unread = listConversations(buildConversations(profile, data.nachrichten, names)).active.filter(room => room.unread.length)

  async function dismiss(ids: string[]) {
    if (!await savePersonal({ art: 'post', nummern: ids })) showError('Die persönliche Änderung konnte nicht gespeichert werden.')
  }
  return (
    <Page title={`Hallo, ${profile.name.trim().split(/\s+/)[0]}`} large>
      {unread.length > 0 && (
        <Section title="Neue Nachrichten" action={{ label: 'Alle ansehen', href: '/messages' }}>
          {unread.slice(0, 3).map(room => (
            <Row
              key={room.slug} title={room.name} strong subtitle={plainText(room.unread.at(-1)!.inhalt)}
              leading={<Avatar name={room.members[0]!} />} href={`/messages/${encodeURIComponent(room.slug)}` as Href}
            />
          ))}
        </Section>
      )}
      {notices.length > 0 && (
        <Section title="Posteingang" action={{ label: 'Alle ansehen', href: '/inbox' }}>
          {notices.map(({ title, notices: items }) => {
            const notice = items.find(item => item.art === 'erwaehnung') ?? items[0]!
            const ids = items.map(item => item.id)
            return (
              <Row
                key={notice.id} title={title} subtitle={noticeSubject(notice)}
                leading={<Icon name="bell" size={20} />} onPress={() => { void openLink(`/os/${notice.ziel}`); void dismiss(ids) }}
                trailing={<IconButton label="Als gelesen markieren" icon="check" size={18} onPress={event => { event.stopPropagation(); void dismiss(ids) }} />}
              />
            )
          })}
        </Section>
      )}
      {polls.length > 0 && (
        <Section title="Aktive Abstimmungen" action={{ label: 'Alle ansehen', href: '/polls' }}>{polls.map(entry => <DiscussionRow key={entry.id} discussion={entry} />)}</Section>
      )}
      <Section title="Meine Aufgaben" action={{ label: 'Alle ansehen', href: '/tasks' }}>
        {tasks.map(task => <TaskRow key={task.id} task={task} />)}
        {!tasks.length && <Empty icon="tasks" text="Gerade ist dir keine offene Aufgabe zugewiesen." />}
      </Section>
      <Section title="Aktuelle Diskussionen" action={{ label: 'Alle ansehen', href: '/questions' }}>
        {discussions.filter(entry => !polls.includes(entry)).slice(0, 5).map(entry => <DiscussionRow key={entry.id} discussion={entry} />)}
        {!discussions.length && <Row title="Die erste Frage stellen" leading={<Icon name="add" />} onPress={() => router.push('/question/new')} />}
      </Section>
      <EventListPreview />
      <View style={styles.end} />
    </Page>
  )
}
const styles = StyleSheet.create({ end: { height: 8 } })
