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

function SearchLink({ close }: { close: () => void }) {
  const { desktop, duo } = useMorning()
  return (
    <MenuLink href="/search" label="Suche" onPress={close} style={[styles.search, desktop ? styles.desktopSearch : duo ? styles.duoSearch : styles.phoneSearch]}>
      <MorningIcon name="search" color={morning.muted} size={16} />
      <Text style={styles.searchLabel} numberOfLines={1}>Suchen</Text>
      {desktop && <Text aria-hidden style={styles.shortcut}>⌘ K</Text>}
    </MenuLink>
  )
}

type Group = 'projects' | 'teams'
type Groups = Record<Group, boolean>
type MenuProps = { close: () => void; hide: () => void; groups: Groups; toggle: (group: Group) => void }

function Directory({ group, groups, toggle, close }: Pick<MenuProps, 'groups' | 'toggle' | 'close'> & { group: Group }) {
  const { phone, duo } = useMorning()
  const path = usePathname()
  const expanded = groups[group]
  const projects = group === 'projects'
  const entries = useSelection(({ data }) => expanded ? projects ? data.projekte : data.teams : undefined)
  const label = projects ? 'Projekte' : 'Teams'
  const base = projects ? '/project' : '/team'
  const active = path.startsWith(base)
  return (
    <>
      <View style={[styles.group, { minHeight: phone ? 48 : duo ? 43 : 46 }]}>
        <Pressable
          accessibilityRole="button" accessibilityLabel={label} aria-expanded={expanded}
          onPress={() => toggle(group)} style={styles.disclosure}
        >
          <Text style={[styles.groupTitle, phone && styles.largeGroupTitle, active && styles.accent]}>{label}</Text>
          <MorningIcon name={expanded ? 'down' : 'next'} color={morning.muted} size={12} />
        </Pressable>
        <MenuLink href={projects ? '/projects' : '/team'} label={'Alle ' + label} onPress={close} style={styles.action}>
          <MorningIcon name="list" color={morning.muted} size={18} />
        </MenuLink>
        <MenuLink href={projects ? '/project/new' : '/team/new'} label={projects ? 'Projekt erstellen' : 'Team erstellen'} onPress={close} style={styles.action}>
          <MorningIcon name="add" color={morning.muted} size={18} />
        </MenuLink>
      </View>
      {entries?.map(item => {
        const name = 'titel' in item ? item.titel : item.name
        const url = base + '/' + item.id
        return (
          <MenuLink key={item.id} href={url as Href} label={name} onPress={close} selected={path === url || path.startsWith(url + '/')}
            style={[styles.item, { minHeight: phone ? 41 : duo ? 34 : 38 }]}>
            {'titel' in item ? <ProjectSymbol value={item.symbol} /> : <MorningIcon name="members" size={18} color={morning.muted} />}
            <Text numberOfLines={1} style={[styles.itemText, phone && styles.largeItemText]}>{name}</Text>
          </MenuLink>
        )
      })}
    </>
  )
}

/** The full-screen menu and both sidebar sizes share destinations and live counters. */
export function NavigationMenu({ close, hide, groups, toggle }: MenuProps) {
  const path = usePathname()
  const { phone, duo, desktop, sidebar } = useMorning()
  const { top, bottom, left, right } = useSafeAreaInsets()
  const name = useSelection(({ profile }) => profile.name) ?? ''
  const questions = useSelection(({ data }) => data.fragen.filter(item => !item.vorstellung && !isClosed(item)).length)
  const tasks = useSelection(({ data, profile }) => data.aufgaben.filter(item => item.person === profile.name && !isDone(item)).length)
  const unread = useConversations().reduce((sum, room) => sum + room.unread.length, 0)
  const labelStyle = [styles.label, phone ? styles.phoneLabel : duo && styles.duoLabel]
  const row = [styles.link, { minHeight: phone ? 44 : duo ? 36 : 40 }]
  return (
    <View role="navigation" aria-label="Hauptnavigation"
      style={[styles.menu, phone ? { flex: 1, paddingLeft: left, paddingRight: right } : { width: sidebar },
        { paddingTop: top, paddingBottom: bottom + (desktop ? 29 : duo ? 6 : 8) }]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={[styles.brand, desktop ? styles.desktopBrand : duo ? styles.duoBrand : styles.phoneBrand]}>
          <Wordmark width={desktop ? 84 : duo ? 78 : 94} />
          <Pressable accessibilityRole="button" accessibilityLabel={phone ? 'Menü schließen' : 'Seitenleiste ausblenden'}
            onPress={phone ? close : hide} style={[styles.toggle, desktop && styles.desktopToggle]}>
            <View style={[styles.toggleFace, !desktop && styles.circle, duo && styles.smallCircle]}>
              <MorningIcon name={phone ? 'close' : 'sidebar'} size={phone ? 16 : 18} />
            </View>
          </Pressable>
        </View>
        {!duo && <SearchLink close={close} />}
        <View style={{ gap: duo ? 3 : 4 }}>
          {destinations.map(({ href, label, icon, matches }) => {
            const selected = matches.test(path)
            return (
              <MenuLink key={href} href={href} label={label} selected={selected} onPress={close} style={row}>
                <MorningIcon name={icon} color={selected ? morning.accent : morning.text} size={phone ? 21 : 18} />
                <Text style={[labelStyle, selected && styles.active]} numberOfLines={1}>{label}</Text>
                <Count value={(icon === 'discussions' ? questions : icon === 'tasks' ? tasks : 0) ?? 0} />
              </MenuLink>
            )
          })}
        </View>
        <View style={{ marginTop: duo ? 13 : 17 }}>
          <Directory group="projects" groups={groups} toggle={toggle} close={close} />
          <Directory group="teams" groups={groups} toggle={toggle} close={close} />
        </View>
      </ScrollView>
      <MenuLink href="/messages" label="Nachrichten" onPress={close} selected={path.startsWith('/messages')} style={row}>
        <MorningIcon name="messages" color={path.startsWith('/messages') ? morning.accent : morning.text} size={phone ? 21 : 18} />
        <Text style={labelStyle} numberOfLines={1}>Nachrichten</Text>
        <Count value={unread} />
      </MenuLink>
      <View style={[styles.footer, desktop && styles.desktopFooter]}>
        <MenuLink href="/account" label={name} onPress={close} style={[styles.profile, !duo && styles.fill]}>
          <Avatar morning name={name} size={duo ? 31 : 35} />
          {!duo && <Text style={styles.name} numberOfLines={1}>{name}</Text>}
        </MenuLink>
        {duo && <SearchLink close={close} />}
        <MenuLink href="/account" label="Einstellungen" onPress={close} style={styles.settings}>
          <View style={duo && [styles.toggleFace, styles.circle, styles.smallCircle]}>
            <MorningIcon name="settings" color={duo ? morning.text : morning.muted} size={18} />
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
  brand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 21, paddingRight: 12 },
  phoneBrand: { height: 56, paddingLeft: 28, paddingRight: 15 },
  duoBrand: { height: 47, paddingRight: 12 },
  desktopBrand: { height: 106, paddingTop: 50, paddingLeft: 24 },
  toggle: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  desktopToggle: { position: 'absolute', top: 6, right: 7 },
  toggleFace: { alignItems: 'center', justifyContent: 'center' },
  circle: { width: 36, height: 36, borderRadius: 18, borderWidth: 0.75, borderColor: morning.line, backgroundColor: morning.card },
  smallCircle: { width: 33, height: 33 },
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: 11 },
  hover: { backgroundColor: morning.line },
  selected: { backgroundColor: morning.selected },
  link: { marginHorizontal: 13, paddingLeft: 13, paddingRight: 9, gap: 12 },
  label: { ...geist(), color: morning.text, fontSize: 15.5, lineHeight: 21, flex: 1 },
  duoLabel: { fontSize: 15.7 },
  phoneLabel: { fontSize: 18, lineHeight: 24, marginLeft: -3 },
  active: { ...geist(615) },
  badge: { backgroundColor: morning.badge, borderRadius: 10, paddingHorizontal: 5, minWidth: 21, minHeight: 20, alignItems: 'center', justifyContent: 'center' },
  number: { ...geist(615), fontSize: 12.2, lineHeight: 16, color: morning.text },
  search: { gap: 8, paddingHorizontal: 12, borderWidth: 0.85, borderColor: morning.line, borderRadius: 22, backgroundColor: '#faf8f5' },
  searchLabel: { ...geist(), color: morning.muted, fontSize: 14, flex: 1 },
  shortcut: { ...geist(), color: morning.muted, fontSize: 12.2 },
  phoneSearch: { marginHorizontal: 21, minHeight: 39, marginTop: 11, marginBottom: 14 },
  desktopSearch: { marginHorizontal: 16, minHeight: 35, marginTop: 5, marginBottom: 9 },
  duoSearch: { flex: 1, minHeight: 32, marginHorizontal: 4 },
  group: { flexDirection: 'row', alignItems: 'stretch', marginHorizontal: 13 },
  disclosure: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingLeft: 13, gap: 9 },
  groupTitle: { ...geist(525), color: morning.muted, fontSize: 15, lineHeight: 22 },
  largeGroupTitle: { fontSize: 16.8 },
  accent: { color: morning.accent },
  action: { width: 37, justifyContent: 'center' },
  item: { marginHorizontal: 13, paddingHorizontal: 14, gap: 12 },
  itemText: { ...geist(), color: morning.text, flex: 1, fontSize: 15, lineHeight: 20 },
  largeItemText: { fontSize: 16.9 },
  footer: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 2 },
  desktopFooter: { marginTop: 25 },
  profile: { minWidth: 44, height: 44, gap: 10, paddingLeft: 6 },
  name: { ...geist(525), color: morning.text, fontSize: 15.3, flex: 1 },
  settings: { width: 44, height: 44, justifyContent: 'center' }
})
