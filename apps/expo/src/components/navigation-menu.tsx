import { Link, usePathname, type Href } from 'expo-router'
import { useState, type ReactNode } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useConversations } from '@/data/use-conversations'
import { useSelection } from '@/data/workspace'
import { isClosed } from '@/domain/discussions'
import { isDone } from '@/domain/tasks'
import { geist, morning, useMorning } from '@/theme/morning'

import { Avatar } from './avatar'
import { MorningIcon, Wordmark } from './morning-icon'
import { usePanels } from './morning-panel'
import { ProjectSymbol } from './project-symbol'

const destinations = [
  { href: '/home', label: 'Start', icon: 'home', matches: /^\/home/ },
  { href: '/events', label: 'Termine', icon: 'calendar', matches: /^\/events/ },
  { href: '/polls', label: 'Abstimmungen', icon: 'poll', matches: /^\/(polls|decision|resolution)/ },
  { href: '/questions', label: 'Diskussionen', icon: 'discussions', matches: /^\/(question|closed|saved)/ },
  { href: '/tasks', label: 'Aufgaben', icon: 'tasks', matches: /^\/task/ },
  { href: '/library', label: 'Dokumentation', icon: 'book', matches: /^\/library/ },
  { href: '/members', label: 'Mitglieder', icon: 'members', matches: /^\/members/ }
] as const

type MenuLinkProps = {
  href: Href; label: string; selected?: boolean; children: ReactNode; onPress: () => void; style?: StyleProp<ViewStyle>
}

function MenuLink({ href, label, selected, children, onPress, style }: MenuLinkProps) {
  const [hover, setHover] = useState(false)
  return (
    <Link href={href} asChild>
      <Pressable
        accessibilityRole="link" accessibilityLabel={label} aria-current={selected ? 'page' : undefined}
        onPress={onPress} onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
        style={StyleSheet.flatten([styles.row, style, hover && styles.hover, selected && styles.selected])}
      >{children}</Pressable>
    </Link>
  )
}

function Count({ value }: { value: number }) {
  if (!value) return null
  return <View style={styles.badge}><Text style={styles.number}>{value > 99 ? '99+' : value}</Text></View>
}

function SearchLink() {
  const { desktop, duo, target, type } = useMorning()
  const { open } = usePanels()
  return (
    <Link href="/search" asChild onPress={event => {
      if ('button' in event && (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return
      event.preventDefault()
      open('search')
    }}>
      <Pressable accessibilityRole="link" accessibilityLabel="Suche"
        style={StyleSheet.flatten([styles.row, styles.search, { minHeight: target }, desktop ? styles.desktopSearch : duo ? styles.duoSearch : styles.phoneSearch])}>
        <MorningIcon name="search" color={morning.muted} size={16} />
        <Text style={[styles.searchLabel, { fontSize: type.nav }]} numberOfLines={1}>Suchen</Text>
        {desktop && <Text aria-hidden style={styles.shortcut}>⌘ K</Text>}
      </Pressable>
    </Link>
  )
}

type Group = 'projects' | 'teams'
type Groups = Record<Group, boolean>
type MenuProps = { close: () => void; hide: () => void; groups: Groups; toggle: (group: Group) => void }

function Directory({ group, groups, toggle, close }: Pick<MenuProps, 'groups' | 'toggle' | 'close'> & { group: Group }) {
  const { phone, target, type } = useMorning()
  const path = usePathname()
  const expanded = groups[group]
  const projects = group === 'projects'
  const entries = useSelection(({ data }) => expanded ? projects ? data.projekte : data.teams : undefined)
  const label = projects ? 'Projekte' : 'Teams'
  const base = projects ? '/project' : '/team'
  const active = path.startsWith(base)
  const action = [styles.action, { width: target }]
  return (
    <>
      <View style={[styles.group, { minHeight: target }]}>
        <Pressable
          accessibilityRole="button" accessibilityLabel={label} aria-expanded={expanded}
          onPress={() => toggle(group)} style={styles.disclosure}
        >
          <Text style={[styles.groupTitle, { fontSize: phone ? 15 : type.meta }, active && styles.accent]}>{label}</Text>
          <MorningIcon name={expanded ? 'down' : 'next'} color={morning.muted} size={12} />
        </Pressable>
        <MenuLink href={projects ? '/projects' : '/team'} label={'Alle ' + label} onPress={close} style={action}>
          <MorningIcon name="list" color={morning.muted} size={phone ? 18 : 16} />
        </MenuLink>
        <MenuLink href={projects ? '/project/new' : '/team/new'} label={projects ? 'Projekt erstellen' : 'Team erstellen'} onPress={close} style={action}>
          <MorningIcon name="add" color={morning.muted} size={phone ? 18 : 16} />
        </MenuLink>
      </View>
      {entries?.map(item => {
        const name = 'titel' in item ? item.titel : item.name
        const url = base + '/' + item.id
        return (
          <MenuLink key={item.id} href={url as Href} label={name} onPress={close} selected={path === url || path.startsWith(url + '/')}
            style={[styles.link, { minHeight: target }]}>
            {'titel' in item ? <ProjectSymbol value={item.symbol} /> : <MorningIcon name="members" size={18} color={morning.muted} />}
            <Text numberOfLines={1} style={[styles.label, { fontSize: type.nav }]}>{name}</Text>
          </MenuLink>
        )
      })}
    </>
  )
}

/** The full-screen menu and both sidebar sizes share destinations and live counters. */
export function NavigationMenu({ close, hide, groups, toggle }: MenuProps) {
  const path = usePathname()
  const { phone, duo, desktop, sidebar, header, target, type } = useMorning()
  const { top, bottom, left, right } = useSafeAreaInsets()
  const name = useSelection(({ profile }) => profile.name) ?? ''
  const questions = useSelection(({ data }) => data.fragen.filter(item => !item.vorstellung && !isClosed(item)).length)
  const tasks = useSelection(({ data, profile }) => data.aufgaben.filter(item => item.person === profile.name && !isDone(item)).length)
  const unread = useConversations().reduce((sum, room) => sum + room.unread.length, 0)
  const labelStyle = [styles.label, { fontSize: type.nav }]
  const row = [styles.link, { minHeight: target }]
  const button = [styles.button, { width: target, height: target }]
  const iconSize = phone ? 19 : duo ? 17 : 16
  return (
    <View role="navigation" aria-label="Hauptnavigation"
      style={[styles.menu, phone ? { flex: 1, paddingLeft: left, paddingRight: right } : { width: sidebar },
        { paddingTop: top, paddingBottom: bottom + (desktop ? 0 : 6) }]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={[styles.brand, { minHeight: header }]}>
          <Wordmark width={phone ? 80 : 70} />
          <Pressable accessibilityRole="button" accessibilityLabel={phone ? 'Menü schließen' : 'Seitenleiste ausblenden'}
            onPress={phone ? close : hide} style={button}>
            <View style={!desktop && styles.circle}>
              <MorningIcon name={phone ? 'close' : 'sidebar'} size={16} />
            </View>
          </Pressable>
        </View>
        {!duo && <SearchLink />}
        {destinations.map(({ href, label, icon, matches }) => {
          const selected = matches.test(path)
          return (
            <MenuLink key={href} href={href} label={label} selected={selected} onPress={close} style={row}>
              <MorningIcon name={icon} color={selected ? morning.accent : morning.text} size={iconSize} />
              <Text style={[labelStyle, selected && styles.active]} numberOfLines={1}>{label}</Text>
              <Count value={(icon === 'discussions' ? questions : icon === 'tasks' ? tasks : 0) ?? 0} />
            </MenuLink>
          )
        })}
        <View style={{ marginTop: 14 }}>
          <Directory group="projects" groups={groups} toggle={toggle} close={close} />
          <Directory group="teams" groups={groups} toggle={toggle} close={close} />
        </View>
      </ScrollView>
      <MenuLink href="/messages" label="Nachrichten" onPress={close} selected={path.startsWith('/messages')} style={row}>
        <MorningIcon name="messages" color={path.startsWith('/messages') ? morning.accent : morning.text} size={iconSize} />
        <Text style={labelStyle} numberOfLines={1}>Nachrichten</Text>
        <Count value={unread} />
      </MenuLink>
      <View style={[styles.footer, { minHeight: header }, desktop && styles.desktopFooter]}>
        <MenuLink href="/account" label={name} onPress={close} style={[styles.profile, { minHeight: target }, !duo && styles.fill]}>
          <Avatar morning name={name} size={desktop ? 24 : 30} />
          {!duo && <Text style={labelStyle} numberOfLines={1}>{name}</Text>}
        </MenuLink>
        {duo && <SearchLink />}
        <MenuLink href="/account" label="Einstellungen" onPress={close} style={button}>
          <View style={duo && styles.circle}>
            <MorningIcon name="settings" color={duo ? morning.text : morning.muted} size={iconSize} />
          </View>
        </MenuLink>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  menu: { backgroundColor: morning.sidebar, borderRightWidth: StyleSheet.hairlineWidth, borderColor: morning.line },
  content: { paddingBottom: 8 },
  brand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 17, paddingRight: 8 },
  button: { alignItems: 'center', justifyContent: 'center' },
  circle: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 16,
    borderWidth: 0.75, borderColor: morning.line, backgroundColor: morning.card },
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: 8 },
  hover: { backgroundColor: morning.line },
  selected: { backgroundColor: morning.selected },
  link: { marginHorizontal: 8, paddingHorizontal: 9, gap: 9 },
  label: { ...geist(), color: morning.text, lineHeight: 21, flex: 1 },
  active: { ...geist(525) },
  badge: { backgroundColor: morning.badge, borderRadius: 9, paddingHorizontal: 5, minWidth: 18, minHeight: 18, alignItems: 'center', justifyContent: 'center' },
  number: { ...geist(525), fontSize: 11.5, lineHeight: 15, color: morning.text },
  search: { gap: 8, paddingHorizontal: 9, borderWidth: 0.85, borderColor: morning.line, borderRadius: 22, backgroundColor: '#faf8f5' },
  searchLabel: { ...geist(), color: morning.muted, flex: 1 },
  shortcut: { ...geist(), color: morning.muted, fontSize: 11.5 },
  phoneSearch: { marginHorizontal: 12, marginTop: 6, marginBottom: 10 },
  desktopSearch: { marginHorizontal: 8, marginTop: 2, marginBottom: 8 },
  duoSearch: { flex: 1, marginHorizontal: 4 },
  group: { flexDirection: 'row', alignItems: 'stretch', marginHorizontal: 8 },
  disclosure: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingLeft: 9, gap: 6 },
  groupTitle: { ...geist(525), color: morning.muted, lineHeight: 20, flexShrink: 1 },
  accent: { color: morning.accent },
  action: { justifyContent: 'center' },
  footer: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, gap: 2, marginTop: 6 },
  desktopFooter: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: morning.line },
  profile: { minWidth: 44, gap: 7, paddingLeft: 5 }
})
