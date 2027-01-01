import { Link } from 'expo-router'
import type { Href } from 'expo-router'
import { useMemo, useState, type ReactNode } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native'

import { Avatar } from '@/components/avatar'
import { MorningIcon } from '@/components/morning-icon'
import { showError } from '@/components/notice'
import { openLink } from '@/components/open-link'
import { openServicePage } from '@/components/private-page'
import { usePrivateResource } from '@/data/private-resource'
import { useMeetings } from '@/data/use-meetings'
import { useNow } from '@/data/use-now'
import { savePersonal, useWorkspace } from '@/data/workspace'
import { inbox } from '@/domain/discovery'
import { restricted } from '@/domain/discussion-workflow'
import { existingReplies, filterDiscussions, isClosed } from '@/domain/discussions'
import { eventList, joinTarget, relevantEvent, type Meeting } from '@/domain/events'
import { noticeSubject } from '@/domain/notifications'
import { ballots } from '@/domain/polls'
import { projectById } from '@/domain/project-index'
import { filterTasks, groupByStatus, statusNames, taskLabel } from '@/domain/tasks'
import { clock, dateTime, dayKey, dayLabel } from '@/domain/time'
import type { Discussion } from '@/domain/types'
import { geist, georgia, morning, useMorning } from '@/theme/morning'
import { isWeb } from '@/theme/tokens'

const firstName = (name: string) => name.trim().split(/\s+/)[0]!

const layouts = {
  phone: { top: 16, gap: 16, taskHeight: 48, topicHeight: 60, avatar: 34 },
  duo: { top: 10, gap: 14, taskHeight: 42, topicHeight: 54, avatar: 32 },
  desktop: { top: 24, gap: 22, taskHeight: 40, topicHeight: 52, avatar: 30 }
}

function HomeLink({ href, children, label, style }: { href: Href; children: ReactNode; label?: string; style?: ViewStyle }) {
  const [pressed, setPressed] = useState(false)
  const [hovered, setHovered] = useState(false)
  return (
    <Link href={href} asChild>
      <Pressable accessibilityRole="link" accessibilityLabel={label}
        onPressIn={() => setPressed(true)} onPressOut={() => setPressed(false)}
        onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
        style={StyleSheet.flatten([styles.row, style, pressed && styles.pressed, hovered && styles.hovered])}>
        {children}
      </Pressable>
    </Link>
  )
}

function SectionTitle({ title, href, action = 'Alle ansehen', onPress, busy }: { title: string; action?: string } & (
  { href: Href; onPress?: never; busy?: never } | { href?: never; onPress: () => void; busy: boolean }
)) {
  const { type, target } = useMorning()
  const text = <Text style={[styles.action, { fontSize: type.action }]}>{action}</Text>
  const actionTarget = { minHeight: target, justifyContent: 'center' } as const
  return (
    <View style={styles.section}>
      <Text role="heading" aria-level={2} style={[styles.sectionTitle, { fontSize: type.section }]}>{title}</Text>
      {onPress
        ? <Pressable role="button" onPress={onPress} disabled={busy} style={actionTarget}>{text}</Pressable>
        : <HomeLink href={href} style={actionTarget}>{text}</HomeLink>}
    </View>
  )
}

function UpcomingEvent({ now, event, reload }: { now: number; event: Meeting; reload: () => void }) {
  const { profile } = useWorkspace()
  const { phone, desktop, target, type } = useMorning()
  const start = event.zeit
  const date = start && new Date(start)
  const join = joinTarget(event, profile.konferenz, now)
  const enter = () => {
    const link = joinTarget(event, profile.konferenz, Date.now())
    if (!link) return void reload()
    if (event.ort.art === 'livekit') openServicePage(`/os/konferenz/${event.id}`)
    else void openLink(link)
  }
  const meta = { ...styles.meta, fontSize: type.meta }
  return (
    <View style={[styles.event, { paddingHorizontal: phone ? 11 : 15 }]}>
      <HomeLink href={`/events/${event.id}`} style={{ flex: 1, gap: phone ? 10 : 12, alignSelf: 'stretch' }}>
        <View style={styles.date}>
          {date ? <>
            <Text style={styles.month}>{date.toLocaleDateString('de-DE', { month: 'short' }).replace('.', '').toUpperCase()}</Text>
            <Text style={styles.day}>{date.getDate()}</Text>
          </> : <MorningIcon name="calendar" size={20} color={morning.accent} />}
        </View>
        <View style={styles.detail}>
          <Text style={[styles.eventTitle, { fontSize: desktop ? 15 : 16 }]} numberOfLines={2}>{event.titel}</Text>
          <View style={styles.eventTime}>
            <Text style={meta}>{start ? clock(start) + '–' + clock(start + event.dauer * 60_000) + (phone ? '' : ' Uhr') : 'Terminfindung'}</Text>
            <View style={styles.privacy}><MorningIcon name="lock" size={13} color={morning.muted} /><Text style={meta}>Privat</Text></View>
          </View>
        </View>
      </HomeLink>
      {join && <Pressable role="button" accessibilityLabel="Videoanruf beitreten" onPress={enter}
        style={({ pressed }) => [{ minHeight: target, justifyContent: 'center' }, pressed && styles.pressed]}>
        <View style={[styles.pill, { minHeight: phone ? 36 : 32 }]}>
          {!phone && <MorningIcon name="video" size={15} color={morning.white} />}
          <Text style={[styles.pillText, { fontSize: type.action }]}>Beitreten</Text>
        </View>
      </Pressable>}
    </View>
  )
}

function CurrentPoll({ poll, now }: { poll: Discussion; now: number }) {
  const { size, phone, type } = useMorning()
  const m = layouts[size]
  const { value } = usePrivateResource<{ teilnahmen: number }>(`/api/umfragen/${poll.id}`)
  const end = poll.umfrage?.frist
  const limit = end && (dayKey(end) === dayKey(now) ? 'heute, ' + clock(end).replace(/:00$/, '') : dateTime(end))
  const count = value?.teilnahmen
  const info = [limit && `Bis ${limit} Uhr`, count !== undefined && `${count}\u00a0${count === 1 ? 'Stimme' : 'Stimmen'}`]
  return (
    <View>
      <SectionTitle title="Offene Abstimmung" href="/polls" />
      <HomeLink href={`/question/${poll.id}`} style={{ minHeight: m.topicHeight }}>
        <View style={[styles.poll, { width: m.avatar, height: m.avatar }]}><MorningIcon name="poll" color={morning.accent} size={16} /></View>
        <View style={styles.detail}>
          <Text style={[styles.topic, { fontSize: type.body }]} numberOfLines={3}>{poll.titel}</Text>
          <Text style={[styles.meta, { fontSize: type.meta }]}>{info.filter(Boolean).join('\u2002·\u2002')}</Text>
        </View>
        <View style={[styles.pill, { minHeight: phone ? 36 : 32 }]}>
          <Text style={[styles.pillText, { fontSize: type.action }]}>Abstimmen</Text>
        </View>
      </HomeLink>
    </View>
  )
}

function InboxSummary({ now }: { now: number }) {
  const { profile, data } = useWorkspace()
  const { size, type } = useMorning()
  const m = layouts[size]
  const groups = inbox(profile, data)
  const [busy, setBusy] = useState(false)
  if (!groups.length) return null
  async function mark(items: typeof groups) {
    if (busy) return
    setBusy(true)
    try {
      const ids = items.flatMap(group => group.notices.map(item => item.id))
      if (!await savePersonal({ art: 'post', nummern: ids })) showError('Der Lesestatus konnte nicht gespeichert werden.')
    } finally { setBusy(false) }
  }
  return (
    <View>
      <SectionTitle title="Posteingang" action="Alles als gelesen markieren" busy={busy} onPress={() => mark(groups)} />
      {groups.slice(0, 3).map(group => {
        const first = group.notices.find(item => item.art === 'erwaehnung') ?? group.notices[0]!
        const { author, zeit: time } = first
        const title = author && first.art === 'erwaehnung' ? firstName(author) + ' hat dich erwähnt'
          : author && first.art === 'antwort' ? firstName(author) + ' hat dir geantwortet' : noticeSubject(first)
        const stamp = time && (dayKey(time) === dayKey(now) ? clock(time) : dayLabel(time, now) === 'Gestern' ? 'Gestern'
          : new Date(time).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }))
        return (
          <Pressable key={first.id} role="button" onPress={() => { void openLink('/os/' + first.ziel); void mark([group]) }}
            style={({ pressed }) => [styles.row, { minHeight: m.topicHeight }, pressed && styles.pressed]}>
            <View>
              {author ? <Avatar morning name={author} size={m.avatar - 2} />
                : <View style={[styles.poll, { width: m.avatar - 2, height: m.avatar - 2 }]}><MorningIcon name="bell" color={morning.accent} size={16} /></View>}
              <View style={styles.dot} />
            </View>
            <View style={styles.detail}>
              <Text style={[styles.topic, { fontSize: type.body }]} numberOfLines={2}>{title}</Text>
              {group.title !== title && <Text style={[styles.meta, { fontSize: type.meta }]} numberOfLines={1}>{group.title}</Text>}
            </View>
            {!!stamp && <Text style={[styles.meta, styles.time, { fontSize: type.meta }]} numberOfLines={1}>{stamp}</Text>}
          </Pressable>
        )
      })}
    </View>
  )
}

export function HomeScreen() {
  const { data, profile } = useWorkspace()
  const { size, phone, duo, desktop, target, type, contentWidth } = useMorning()
  const m = layouts[size]
  const now = useNow()
  const { value, reload } = useMeetings(!!profile.konferenz)
  const event = eventList(value ?? [], now, false).find(item => relevantEvent(item, profile.id, now))
  const hour = new Date(now).getHours()
  const greeting = hour < 12 ? 'Guten Morgen' : hour < 18 ? 'Guten Tag' : 'Guten Abend'
  const name = firstName(profile.name)
  const tasks = useMemo(() => groupByStatus(filterTasks(data.aufgaben, 'mine', profile.name)).flatMap(group => group.tasks),
    [data.aufgaben, profile.name])
  const topics = useMemo(() => filterDiscussions(data.fragen, 'open', profile.name).filter(item => !item.umfrage?.zentral && !restricted(item.id, profile)),
    [data.fragen, profile])
  const poll = useMemo(() => ballots(data.fragen, false, now).find(item => !restricted(item.id, profile)), [data.fragen, now, profile])
  const intros = useMemo(() => data.fragen.filter(item => item.vorstellung && item.person !== profile.name && !isClosed(item) && !restricted(item.id, profile))
    .sort((a, b) => b.zeit - a.zeit).slice(0, 2).map(item => item.person), [data.fragen, profile])
  const more = duo && tasks.length > 2
  const taskHeight = Math.max(target, m.taskHeight)
  return (
    <ScrollView style={styles.page} contentContainerStyle={{
      alignItems: 'center', paddingHorizontal: phone ? 20 : 36, paddingTop: m.top, paddingBottom: 84
    }}>
      <View style={{ width: '100%', maxWidth: contentWidth, gap: m.gap }}>
        <Text role="heading" aria-level={1} style={[styles.greeting, { fontSize: type.title, lineHeight: type.titleLine, letterSpacing: -type.title * 0.03 }]}>
          {greeting}, <Text style={georgia(true)}>{name}.</Text>
        </Text>
        {event && <UpcomingEvent now={now} event={event} reload={reload} />}
        <View>
          <SectionTitle title="Meine Aufgaben" action={more ? `Alle ${tasks.length} ansehen` : 'Alle Aufgaben'}
            href={more ? '/tasks/mine' : '/tasks'} />
          {tasks.slice(0, desktop ? 3 : 2).map((task, index) => (
            <HomeLink key={task.id} href={`/task/${task.id}`} label={`${task.titel}, ${statusNames[task.status]}, ${taskLabel(task)}`}
              style={{ minHeight: taskHeight }}>
              {!!index && <View style={styles.rule} />}
              <View style={[styles.status, task.status === 'arbeit' && styles.active]} aria-hidden>
                {task.status === 'arbeit' && <View style={styles.half} />}
              </View>
              <Text style={[styles.topic, styles.flex, { fontSize: type.body }]} numberOfLines={2}>{task.titel}</Text>
              {!phone && <Text style={[styles.meta, { fontSize: type.meta }]}>{taskLabel(task)}</Text>}
            </HomeLink>
          ))}
          {!tasks.length && <Text style={[styles.meta, { fontSize: type.meta, paddingVertical: 6 }]}>Gerade ist dir keine offene Aufgabe zugewiesen.</Text>}
        </View>

        <View>
          <SectionTitle title="Diskussionen" href="/questions" />
          {topics.slice(0, duo ? 2 : 3).map(item => {
            const count = existingReplies(item).length
            const project = !phone && projectById(data.projekte, item.projekt)?.titel
            const details = [item.person, `${count}\u00a0${count === 1 ? 'Antwort' : 'Antworten'}`, project]
            return (
              <HomeLink key={item.id} href={`/question/${item.id}`} style={{ minHeight: m.topicHeight }}>
                <Avatar morning name={item.person} size={m.avatar} />
                <View style={styles.detail}>
                  <Text style={[styles.topic, { fontSize: type.body }]} numberOfLines={2}>{item.titel}</Text>
                  <Text style={[styles.meta, { fontSize: type.meta }]} numberOfLines={1}>{details.filter(Boolean).join('\u2002·\u2002')}</Text>
                </View>
                {!phone && <MorningIcon name="next" size={15} color={morning.muted} />}
              </HomeLink>
            )
          })}
          {!topics.length && <HomeLink href="/question/new" style={{ minHeight: target }}><Text style={[styles.action, { fontSize: type.action }]}>Die erste Frage stellen</Text></HomeLink>}
        </View>
        {poll && <CurrentPoll poll={poll} now={now} />}
        <InboxSummary now={now} />
        {!!intros.length && (
          <View>
            <SectionTitle title="Vorstellungen" href="/questions/introductions" />
            <HomeLink href="/questions/introductions" style={{ minHeight: m.topicHeight }}>
              <View style={styles.intros}>
                {intros.map((person, i) => <View key={person + i} style={i > 0 && styles.overlap}><Avatar morning name={person} size={m.avatar} /></View>)}
              </View>
              <Text style={[styles.topic, styles.flex, { fontSize: type.body }]}>{intros.map(firstName).join(' und ')} {intros.length === 1 ? 'ist' : 'sind'} neu bei MITTE.</Text>
              <MorningIcon name="next" size={15} color={morning.muted} />
            </HomeLink>
          </View>
        )}
      </View>
    </ScrollView>
  )
}

const gradient = 'linear-gradient(125deg, #A82F1B, #C54B27)'
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: morning.background },
  flex: { flex: 1 },
  greeting: { ...georgia(), color: morning.text },
  section: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 8 },
  sectionTitle: { ...geist(615), color: morning.text, letterSpacing: -0.3, lineHeight: 22 },
  action: { ...geist(525), color: morning.accent, letterSpacing: -0.1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 5 },
  pressed: { opacity: 0.6 },
  hovered: { opacity: 0.8 },
  event: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: morning.card,
    minHeight: 72, borderRadius: 14, borderWidth: 1, borderColor: '#E4DCD1', boxShadow: '0px 2px 6px rgba(46,34,22,0.04)'
  },
  date: { width: 40, minHeight: 40, justifyContent: 'center', alignItems: 'center', borderRadius: 10, borderWidth: 1, borderColor: '#E7DBD1', backgroundColor: '#FFFDFC' },
  month: { ...geist(615), fontSize: 10, color: morning.accent, letterSpacing: 0.3, textAlign: 'center' },
  day: { ...geist(615), fontSize: 17, color: morning.text },
  eventTitle: { ...geist(615), color: morning.text, letterSpacing: -0.2 },
  eventTime: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 9 },
  privacy: { flexDirection: 'row', gap: 3, alignItems: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 12, borderRadius: 60, backgroundColor: morning.accent,
    ...(isWeb ? { backgroundImage: gradient } : { experimental_backgroundImage: gradient }) },
  pillText: { ...geist(525), color: morning.white, letterSpacing: -0.2 },
  rule: { position: 'absolute', top: 0, left: 27, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: morning.line },
  status: { width: 15, height: 15, marginLeft: 2, overflow: 'hidden', borderRadius: 8, borderWidth: 1.3, borderColor: morning.orange },
  active: { borderColor: morning.green },
  half: { alignSelf: 'flex-end', width: '50%', height: '100%', backgroundColor: morning.green },
  detail: { flex: 1, gap: 1 },
  topic: { ...geist('list'), color: morning.text, letterSpacing: -0.1, lineHeight: 21 },
  meta: { ...geist(), color: morning.muted, lineHeight: 17 },
  poll: { borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: morning.selected },
  dot: { position: 'absolute', top: -1, right: -1, width: 10, height: 10, borderRadius: 5, borderWidth: 1.5, borderColor: morning.background, backgroundColor: morning.accent },
  time: { maxWidth: '25%', marginBottom: 18 },
  intros: { flexDirection: 'row', alignItems: 'center' },
  overlap: { marginLeft: -9, borderWidth: 2, borderColor: morning.background, borderRadius: 40 }
})
