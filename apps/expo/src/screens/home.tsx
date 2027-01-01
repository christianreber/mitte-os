import { Link } from 'expo-router'
import type { Href } from 'expo-router'
import { useMemo, useState, type ReactNode } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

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

// Measure the three compositions independently. The unfolded screen has the least vertical room.
const layouts = {
  phone: { height: 874, top: 23, title: 37, titleLine: 42, afterTitle: 33, section: 18.5, action: 13.1, gap: 20,
    task: 16.3, taskHeight: 53, topic: 16.4, topicHeight: 65, avatar: 37, meta: 14 },
  duo: { height: 632, top: 9, title: 34.8, titleLine: 42, afterTitle: 23, section: 17.5, action: 13.1, gap: 18,
    task: 15.9, taskHeight: 43, topic: 16, topicHeight: 54, avatar: 34, meta: 13.7 },
  desktop: { height: 900, top: 37, title: 46.5, titleLine: 56, afterTitle: 43, section: 20.5, action: 13.8, gap: 44,
    task: 17.7, taskHeight: 55, topic: 17.7, topicHeight: 71, avatar: 40, meta: 14.6 }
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
  const m = layouts[useMorning().size]
  const text = <Text style={[styles.action, { fontSize: m.action }]}>{action}</Text>
  return (
    <View style={styles.section}>
      <Text role="heading" aria-level={2} style={[styles.sectionTitle, { fontSize: m.section }]}>{title}</Text>
      {onPress
        ? <Pressable role="button" onPress={onPress} disabled={busy} style={styles.actionTarget}>{text}</Pressable>
        : <HomeLink href={href} style={styles.actionTarget}>{text}</HomeLink>}
    </View>
  )
}

function UpcomingEvent({ now, event, reload }: { now: number; event: Meeting; reload: () => void }) {
  const { profile } = useWorkspace()
  const { phone, desktop, size } = useMorning()
  const start = event.zeit
  const date = start && new Date(start)
  const join = joinTarget(event, profile.konferenz, now)
  const enter = () => {
    const link = joinTarget(event, profile.konferenz, Date.now())
    if (!link) return void reload()
    if (event.ort.art === 'livekit') openServicePage(`/os/konferenz/${event.id}`)
    else void openLink(link)
  }
  const edge = phone ? 14 : desktop ? 24 : 20
  const tile = phone ? 41 : desktop ? 53 : 46
  const meta = { ...styles.meta, fontSize: phone ? 13.7 : desktop ? 15.9 : 14.8 }
  return (
    <View style={[styles.event, { minHeight: phone ? 89 : desktop ? 100 : 79, paddingHorizontal: edge - 1, marginBottom: layouts[size].gap }]}>
      <HomeLink href={`/events/${event.id}`} style={{ flex: 1, gap: phone ? 12 : 17, alignSelf: 'stretch' }}>
        <View style={[styles.date, { width: tile, minHeight: tile }]}>
          {date ? <>
            <Text style={[styles.month, { fontSize: tile * 0.228 }]}>{date.toLocaleDateString('de-DE', { month: 'short' }).replace('.', '').toUpperCase()}</Text>
            <Text style={[styles.day, { fontSize: tile * 0.415 }]}>{date.getDate()}</Text>
          </> : <MorningIcon name="calendar" size={20} color={morning.accent} />}
        </View>
        <View style={styles.detail}>
          <Text style={[styles.eventTitle, { fontSize: phone ? 15.8 : desktop ? 19.8 : 17.7 }]} numberOfLines={2}>{event.titel}</Text>
          <View style={styles.eventTime}>
            <Text style={meta}>{start ? clock(start) + '–' + clock(start + event.dauer * 60_000) + (phone ? '' : ' Uhr') : 'Terminfindung'}</Text>
            <View style={styles.privacy}><MorningIcon name="lock" size={13} color={morning.muted} /><Text style={meta}>Privat</Text></View>
          </View>
        </View>
      </HomeLink>
      {join && <Pressable role="button" accessibilityLabel="Videoanruf beitreten" hitSlop={4} onPress={enter}
        style={({ pressed }) => [styles.pill, { minHeight: phone ? 36 : desktop ? 44 : 39, paddingHorizontal: phone ? 13 : 20 }, pressed && styles.pressed]}>
        {!phone && <MorningIcon name="video" size={16} color={morning.white} />}
        <Text style={[styles.pillText, { fontSize: phone ? 13.8 : desktop ? 15.5 : 14.6 }]}>Beitreten</Text>
      </Pressable>}
    </View>
  )
}

function CurrentPoll({ poll, now }: { poll: Discussion; now: number }) {
  const { size, phone, desktop } = useMorning()
  const m = layouts[size]
  const { value } = usePrivateResource<{ teilnahmen: number }>(`/api/umfragen/${poll.id}`)
  const end = poll.umfrage?.frist
  const limit = end && (dayKey(end) === dayKey(now) ? 'heute, ' + clock(end).replace(/:00$/, '') : dateTime(end))
  const count = value?.teilnahmen
  const info = [limit && `Bis ${limit} Uhr`, count !== undefined && `${count}\u00a0${count === 1 ? 'Stimme' : 'Stimmen'}`]
  return (
    <View style={{ marginTop: m.gap }}>
      <SectionTitle title="Offene Abstimmung" href="/polls" />
      <HomeLink href={`/question/${poll.id}`} style={{ minHeight: m.topicHeight }}>
        <View style={[styles.poll, { width: m.avatar, height: m.avatar }]}><MorningIcon name="poll" color={morning.accent} size={19} /></View>
        <View style={styles.detail}>
          <Text style={[styles.topic, { fontSize: desktop ? 18.5 : m.topic }]} numberOfLines={3}>{poll.titel}</Text>
          <Text style={[styles.meta, { fontSize: m.meta }]}>{info.filter(Boolean).join('\u2002·\u2002')}</Text>
        </View>
        <View style={[styles.pill, { minHeight: desktop ? 44 : 38, paddingHorizontal: phone ? 12 : 18 }]}>
          <Text style={[styles.pillText, { fontSize: desktop ? 15 : 14 }]}>Abstimmen</Text>
        </View>
      </HomeLink>
    </View>
  )
}

function InboxSummary({ now }: { now: number }) {
  const { profile, data } = useWorkspace()
  const { size, desktop } = useMorning()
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
    <View style={{ marginTop: m.gap }}>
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
              <Text style={[styles.topic, { fontSize: desktop ? 15.5 : 14.8 }]} numberOfLines={2}>{title}</Text>
              {group.title !== title && <Text style={[styles.meta, { fontSize: desktop ? 13.6 : 13 }]} numberOfLines={1}>{group.title}</Text>}
            </View>
            {!!stamp && <Text style={[styles.meta, styles.time]} numberOfLines={1}>{stamp}</Text>}
          </Pressable>
        )
      })}
    </View>
  )
}

export function HomeScreen() {
  const { data, profile } = useWorkspace()
  const { size, phone, duo, desktop } = useMorning()
  const { height } = useWindowDimensions()
  const { top } = useSafeAreaInsets()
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
  // Keep the first composition clear of the incoming-message preview. In sparse
  // workspaces the next section follows immediately, even on a tall display.
  const overviewHeight = event && tasks.length && topics.length
    ? Math.max(0, Math.min(height - top, m.height) - (desktop ? 64 : 56) - m.top - m.gap) : 0
  return (
    <ScrollView style={styles.page} contentContainerStyle={{
      alignItems: 'center', paddingHorizontal: phone ? 23 : 43, paddingTop: m.top, paddingBottom: 92
    }}>
      <View style={[styles.content, { minHeight: overviewHeight }]}>
        <Text role="heading" aria-level={1} style={[styles.greeting, { fontSize: m.title, lineHeight: m.titleLine, letterSpacing: -m.title * 0.031, marginBottom: m.afterTitle }]}>
          {greeting},{phone ? '\n' : ' '}<Text style={georgia(true)}>{name}.</Text>
        </Text>
        {event && <UpcomingEvent now={now} event={event} reload={reload} />}
        <SectionTitle title="Meine Aufgaben" action={more ? `Alle ${tasks.length} ansehen` : 'Alle Aufgaben'}
          href={more ? '/tasks/mine' : '/tasks'} />
        <View>
          {tasks.slice(0, desktop ? 3 : 2).map((task, index) => (
            <HomeLink key={task.id} href={`/task/${task.id}`} label={`${task.titel}, ${statusNames[task.status]}, ${taskLabel(task)}`}
              style={{ minHeight: m.taskHeight, gap: 13 }}>
              {!!index && <View style={styles.rule} />}
              <View style={[styles.status, task.status === 'arbeit' && styles.active]} aria-hidden>
                {task.status === 'arbeit' && <View style={styles.half} />}
              </View>
              <Text style={[styles.task, { fontSize: m.task }]} numberOfLines={2}>{task.titel}</Text>
              {!phone && <Text style={[styles.meta, { fontSize: desktop ? 14.6 : 13.5 }]}>{taskLabel(task)}</Text>}
            </HomeLink>
          ))}
          {!tasks.length && <Text style={[styles.empty, { fontSize: m.meta }]}>Gerade ist dir keine offene Aufgabe zugewiesen.</Text>}
        </View>

        <View style={{ marginTop: phone ? 0 : 5 }}>
          <SectionTitle title="Diskussionen" href="/questions" />
          {topics.slice(0, duo ? 2 : 3).map(item => {
            const count = existingReplies(item).length
            const project = !phone && projectById(data.projekte, item.projekt)?.titel
            const details = [item.person, `${count}\u00a0${count === 1 ? 'Antwort' : 'Antworten'}`, project]
            return (
              <HomeLink key={item.id} href={`/question/${item.id}`} style={{ minHeight: m.topicHeight }}>
                <Avatar morning name={item.person} size={m.avatar} />
                <View style={styles.detail}>
                  <Text style={[styles.topic, { fontSize: m.topic }]} numberOfLines={2}>{item.titel}</Text>
                  <Text style={[styles.meta, { fontSize: m.meta }]} numberOfLines={1}>{details.filter(Boolean).join('\u2002·\u2002')}</Text>
                </View>
                {!phone && <MorningIcon name="next" size={15} color={morning.muted} />}
              </HomeLink>
            )
          })}
          {!topics.length && <HomeLink href="/question/new"><Text style={[styles.action, { fontSize: m.meta }]}>Die erste Frage stellen</Text></HomeLink>}
        </View>
      </View>
      <View style={styles.content}>
        {poll && <CurrentPoll poll={poll} now={now} />}
        <InboxSummary now={now} />
        {!!intros.length && (
          <View style={{ marginTop: m.gap }}>
            <SectionTitle title="Vorstellungen" href="/questions/introductions" />
            <HomeLink href="/questions/introductions" style={{ minHeight: m.topicHeight }}>
              <View style={styles.intros}>
                {intros.map((person, i) => <View key={person + i} style={i > 0 && styles.overlap}><Avatar morning name={person} size={m.avatar} /></View>)}
              </View>
              <Text style={[styles.topic, styles.flex, { fontSize: m.topic }]}>{intros.map(firstName).join(' und ')} {intros.length === 1 ? 'ist' : 'sind'} neu bei MITTE.</Text>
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
  content: { width: '100%', maxWidth: 857 },
  flex: { flex: 1 },
  greeting: { ...georgia(), color: morning.text },
  section: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 8, minHeight: 44 },
  sectionTitle: { ...geist(615), color: morning.text, letterSpacing: -0.5 },
  action: { ...geist(525), color: morning.accent, letterSpacing: -0.2 },
  actionTarget: { minHeight: 44, justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: 44, paddingVertical: 5 },
  pressed: { opacity: 0.6 },
  hovered: { opacity: 0.8 },
  event: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: morning.card,
    borderRadius: 20, borderWidth: 1, borderColor: '#E4DCD1', boxShadow: '0px 4px 9px rgba(46,34,22,0.05)'
  },
  date: { justifyContent: 'center', alignItems: 'center', borderRadius: 13, borderWidth: 1, borderColor: '#E7DBD1', backgroundColor: '#FFFDFC' },
  month: { ...geist(615), color: morning.accent, letterSpacing: 0.4, textAlign: 'center' },
  day: { ...geist(615), color: morning.text },
  eventTitle: { ...geist(615), color: morning.text, letterSpacing: -0.35 },
  eventTime: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 9 },
  privacy: { flexDirection: 'row', gap: 3, alignItems: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 60, backgroundColor: morning.accent,
    ...(isWeb ? { backgroundImage: gradient } : { experimental_backgroundImage: gradient }) },
  pillText: { ...geist(525), color: morning.white, letterSpacing: -0.2 },
  task: { ...geist(), color: morning.text, letterSpacing: -0.25, flex: 1 },
  rule: { position: 'absolute', top: 0, left: 33, right: 0, height: 1, backgroundColor: morning.line },
  status: { width: 17, height: 17, marginLeft: 3, overflow: 'hidden', borderRadius: 9, borderWidth: 1.4, borderColor: morning.orange },
  active: { borderColor: morning.green },
  half: { alignSelf: 'flex-end', width: '50%', height: '100%', backgroundColor: morning.green },
  empty: { ...geist(), color: morning.muted, paddingVertical: 10 },
  detail: { flex: 1, gap: 3 },
  topic: { ...geist(525), color: morning.text, letterSpacing: -0.25 },
  meta: { ...geist(), color: morning.muted, letterSpacing: -0.15 },
  poll: { borderRadius: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: morning.selected },
  dot: { position: 'absolute', top: -1, right: -1, width: 10, height: 10, borderRadius: 5, borderWidth: 1.5, borderColor: morning.background, backgroundColor: morning.accent },
  time: { fontSize: 12.8, maxWidth: '25%', marginBottom: 19 },
  intros: { flexDirection: 'row', alignItems: 'center' },
  overlap: { marginLeft: -9, borderWidth: 2, borderColor: morning.background, borderRadius: 40 }
})
