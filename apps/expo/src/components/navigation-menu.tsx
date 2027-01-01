import { Link, router, usePathname, type Href } from 'expo-router'
import { useId, useState, type ReactNode } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { isDevelopmentPath, useRecentSessions } from '@/data/development-history'
import { useConversations } from '@/data/use-conversations'
import { useSelection } from '@/data/workspace'
import { isClosed } from '@/domain/discussions'
import { isDone } from '@/domain/tasks'
import { geist, morning, useMorning } from '@/theme/morning'
import { desktopLayout, isWeb } from '@/theme/tokens'

import { Avatar } from './avatar'
import { Icon } from './icon'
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
  href: Href; label: string; selected?: boolean; hint?: string; children: ReactNode; onPress: () => void; style?: StyleProp<ViewStyle>
}

function MenuLink({ href, label, selected, hint, children, onPress, style }: MenuLinkProps) {
  const [hover, setHover] = useState(false)
  const description = useId()
  return (
    <Link href={href} asChild>
      <Pressable
        accessibilityRole="link" accessibilityLabel={label} accessibilityHint={hint} aria-describedby={hint ? description : undefined} aria-current={selected ? 'page' : undefined}
        onPress={onPress} onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}
        style={StyleSheet.flatten([styles.row, style, hover && styles.hover, selected && styles.selected])}
      >
        {children}
        {isWeb && hint && <Text nativeID={description} style={styles.hidden}>{hint}</Text>}
      </Pressable>
    </Link>
  )
}

function Count({ value }: { value: number }) {
  if (!value) return null
  return <View style={styles.badge}><Text style={styles.number}>{value > 99 ? '99+' : value}</Text></View>
}

function SearchLink() {
  const { target, phone, compact } = useMorning()
  const { open } = usePanels()
  return (
    <Link href="/search" asChild onPress={event => {
      if ('button' in event && (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return
      event.preventDefault()
      open('search')
    }}>
      <Pressable accessibilityRole="link" accessibilityLabel="Suche" accessibilityHint="⌘ K / Ctrl K"
        style={StyleSheet.flatten([styles.button, { width: target, height: target }])}>
        <MorningIcon name="search" color={morning.muted} size={compact ? desktopLayout.navIcon : phone ? 19 : 17} />
      </Pressable>
    </Link>
  )
}

type Group = 'projects' | 'teams'
type Groups = Record<Group, boolean>
type MenuProps = { drawer: boolean; rail: boolean; close: () => void; resize: () => void; groups: Groups; toggle: (group: Group) => void }

function Directory({ group, groups, toggle, close, rail }: Pick<MenuProps, 'groups' | 'toggle' | 'close' | 'rail'> & { group: Group }) {
  const { phone, compact, target, type } = useMorning()
  const path = usePathname()
  const expanded = !rail && groups[group]
  const projects = group === 'projects'
  const entries = useSelection(({ data }) => expanded ? projects ? data.projekte : data.teams : undefined)
  const label = projects ? 'Projekte' : 'Teams'
  const base = projects ? '/project' : '/team'
  const active = path.startsWith(base)
  const action = [styles.action, { width: target }]
  const index = projects ? '/projects' : '/team'
  const icon = compact ? desktopLayout.navIcon : phone ? 18 : 16
  return (
    <>
      <View style={[!rail && styles.group, { minHeight: target }]}>
        {!rail && <Pressable
          accessibilityRole="button" accessibilityLabel={label} aria-expanded={expanded}
          onPress={() => toggle(group)} style={styles.disclosure}
        >
          <Text style={[styles.groupTitle, { fontSize: phone && !compact ? 15 : type.meta }, active && styles.current]}>{label}</Text>
          <MorningIcon name={expanded ? 'down' : 'next'} color={morning.muted} size={12} />
        </Pressable>}
        <MenuLink href={index} label={'Alle ' + label} onPress={close} selected={(active && !expanded) || path === index}
          style={rail ? [styles.railLink, styles.fill] : action}>
          {rail ? <Icon name={group} size={icon} color={active ? morning.text : morning.muted} />
            : <MorningIcon name="list" color={morning.muted} size={icon} />}
        </MenuLink>
        {!rail && <MenuLink href={projects ? '/project/new' : '/team/new'} label={projects ? 'Projekt erstellen' : 'Team erstellen'} onPress={close} style={action}>
          <MorningIcon name="add" color={morning.muted} size={icon} />
        </MenuLink>}
      </View>
      {entries?.map(item => {
        const name = 'titel' in item ? item.titel : item.name
        const url = base + '/' + item.id
        return (
          <MenuLink key={item.id} href={url as Href} label={name} onPress={close} selected={path === url || path.startsWith(url + '/')}
            style={[styles.link, { minHeight: target }]}>
            {'titel' in item ? <ProjectSymbol value={item.symbol} size={compact ? icon : 18} /> : <MorningIcon name="members" size={compact ? icon : 18} color={morning.muted} />}
            <Text numberOfLines={1} style={[styles.label, { fontSize: type.nav }]}>{name}</Text>
          </MenuLink>
        )
      })}
    </>
  )
}

function SessionHistory({ rail, close, resize }: Pick<MenuProps, 'rail' | 'close' | 'resize'>) {
  const { target, type } = useMorning()
  const path = usePathname()
  const entries = useRecentSessions()
  const button = [styles.button, { width: target, height: target }]
  return (
    <View style={styles.section}>
      <View style={rail ? styles.railActions : [styles.group, styles.historyHeader]}>
        {rail ? <Pressable accessibilityRole="button" accessibilityLabel="Letzte Sessions" onPress={resize} style={button}>
          <MorningIcon name="history" size={16} color={morning.muted} />
        </Pressable> : <Text role="heading" style={[styles.groupTitle, styles.fill, { fontSize: type.meta }]}>Letzte Sessions</Text>}
        <Link href="/entwicklung?compose=1" asChild onPress={event => {
          if ('button' in event && (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) return
          if (path === '/entwicklung') {
            event.preventDefault()
            router.setParams({ compose: '1' })
          }
          close()
        }}>
          <Pressable accessibilityRole="link" accessibilityLabel="Auftrag schreiben" style={StyleSheet.flatten(button)}>
            <MorningIcon name="add" size={18} />
          </Pressable>
        </Link>
      </View>
      {!rail && entries?.map(item => {
        const selected = path === '/entwicklung/' + item.id
        return (
          <MenuLink key={item.id} href={`/entwicklung/${item.id}`} label={item.title} onPress={close} selected={selected}
            hint={item.updating ? 'In Arbeit' : undefined} style={[styles.link, { minHeight: target }]}>
            {item.shared && <MorningIcon name="members" size={14} color={morning.muted} />}
            <Text numberOfLines={1} style={[styles.label, { fontSize: type.nav }, selected && styles.active]}>{item.title}</Text>
            {item.updating && <View style={styles.running} />}
          </MenuLink>
        )
      })}
      {!rail && entries?.length === 0 && <Text style={[styles.empty, { fontSize: type.meta }]}>Noch keine Sessions</Text>}
    </View>
  )
}

/** The full-screen menu and both sidebar sizes share destinations and live counters. */
export function NavigationMenu({ drawer, rail, close, resize, groups, toggle }: MenuProps) {
  const path = usePathname()
  const { phone, duo, desktop, compact, sidebar, header, target, type } = useMorning()
  const { top, bottom, left, right } = useSafeAreaInsets()
  const name = useSelection(({ profile }) => profile.name) ?? ''
  const development = useSelection(({ profile }) => isWeb && profile.development === true)
  const inDevelopment = development && isDevelopmentPath(path)
  const questions = useSelection(({ data }) => data.fragen.filter(item => !item.vorstellung && !isClosed(item)).length)
  const tasks = useSelection(({ data, profile }) => data.aufgaben.filter(item => item.person === profile.name && !isDone(item)).length)
  const unread = useConversations().reduce((sum, room) => sum + room.unread.length, 0)
  const labelStyle = [styles.label, { fontSize: type.nav }]
  const row = [rail ? styles.railLink : styles.link, { minHeight: target }]
  const button = [styles.button, { width: target, height: target }]
  const iconSize = compact ? desktopLayout.navIcon : phone ? 19 : duo ? 17 : 16
  const fullScreen = phone && !compact
  const toggleLabel = drawer ? 'Menü schließen' : !compact ? 'Seitenleiste ausblenden'
    : rail ? 'Seitenleiste ausklappen' : 'Seitenleiste einklappen'
  return (
    <View role="navigation" aria-label="Hauptnavigation" nativeID={rail ? 'navigation-rail' : undefined}
      style={[styles.menu, fullScreen ? { flex: 1, paddingLeft: left, paddingRight: right } : { width: rail ? desktopLayout.rail : sidebar },
        { paddingTop: top, paddingBottom: bottom + (desktop || compact ? 0 : 6) }]}>
      <ScrollView nativeID={rail ? 'rail-links' : undefined} showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        <View style={[rail ? styles.railBrand : styles.brand, { minHeight: header }]}>
          <Wordmark width={rail ? 44 : fullScreen ? 80 : 70} />
          {!rail && <View style={styles.fill} />}
          <SearchLink />
          <Pressable accessibilityRole="button" accessibilityLabel={toggleLabel} aria-expanded={!drawer && compact ? !rail : undefined}
            onPress={resize} style={button}>
            <View style={!desktop && !compact && styles.circle}>
              <MorningIcon name={drawer ? 'close' : 'sidebar'} size={16} />
            </View>
          </Pressable>
        </View>
        {!inDevelopment && destinations.map(({ href, label, icon, matches }) => {
          const selected = matches.test(path)
          const count = (icon === 'discussions' ? questions : icon === 'tasks' ? tasks : 0) ?? 0
          return (
            <MenuLink key={href} href={href} label={label} selected={selected} onPress={close} style={row}
              hint={count ? count + ' offen' : undefined}>
              <MorningIcon name={icon} size={iconSize} color={rail && !selected ? morning.muted : morning.text} />
              {!rail && <Text style={[labelStyle, selected && styles.active]} numberOfLines={1}>{label}</Text>}
              {!rail && <Count value={count} />}
            </MenuLink>
          )
        })}
        {development && (
          <MenuLink href="/entwicklung" label="Entwicklung" selected={path === '/entwicklung'} onPress={close} style={row}>
            <Icon name="code" color={inDevelopment ? morning.accent : rail ? morning.muted : morning.text} size={iconSize} />
            {!rail && <Text style={[labelStyle, inDevelopment && styles.active]} numberOfLines={1}>Entwicklung</Text>}
          </MenuLink>
        )}
        {inDevelopment ? <SessionHistory rail={rail} close={close} resize={resize} /> : <View style={styles.section}>
          <Directory group="projects" rail={rail} groups={groups} toggle={toggle} close={close} />
          <Directory group="teams" rail={rail} groups={groups} toggle={toggle} close={close} />
        </View>}
      </ScrollView>
      {inDevelopment && <MenuLink href="/home" label="Zurück zu MITTE OS" onPress={close} style={row}>
        <MorningIcon name="previous" size={iconSize} color={morning.muted} />
        {!rail && <Text style={labelStyle} numberOfLines={1}>Zurück zu MITTE OS</Text>}
      </MenuLink>}
      <MenuLink href="/messages" label="Nachrichten" hint={unread ? unread + ' ungelesen' : undefined}
        onPress={close} selected={path.startsWith('/messages')} style={row}>
        <MorningIcon name="messages" size={iconSize} color={rail && !path.startsWith('/messages') ? morning.muted : morning.text} />
        {!rail && <Text style={labelStyle} numberOfLines={1}>Nachrichten</Text>}
        {rail ? unread > 0 && <View style={styles.dot} /> : <Count value={unread} />}
      </MenuLink>
      <View style={[styles.footer, rail && styles.railFooter, { minHeight: header }, (desktop || compact) && styles.desktopFooter]}>
        <MenuLink href="/account" label={name} onPress={close} selected={path.startsWith('/account')}
          style={rail ? button : [styles.profile, { minHeight: target }, styles.fill]}>
          <Avatar morning name={name} size={compact ? desktopLayout.avatar : desktop ? 24 : 30} />
          {!rail && <Text style={labelStyle} numberOfLines={1}>{name}</Text>}
        </MenuLink>
        <MenuLink href="/account" label="Einstellungen" onPress={close} style={button}>
          <View style={duo && !compact && styles.circle}>
            <MorningIcon name="settings" color={duo && !compact ? morning.text : morning.muted} size={iconSize} />
          </View>
        </MenuLink>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  hidden: { display: 'none' },
  fill: { flex: 1 },
  menu: { maxWidth: '100%', backgroundColor: morning.sidebar, borderRightWidth: StyleSheet.hairlineWidth, borderColor: morning.line },
  content: { paddingBottom: 8, gap: 1 },
  brand: { flexDirection: 'row', alignItems: 'center', paddingLeft: 17, paddingRight: 8 },
  railBrand: { alignItems: 'center', paddingVertical: 6 },
  button: { alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  circle: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 16,
    borderWidth: 0.75, borderColor: morning.line, backgroundColor: morning.card },
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: 8 },
  hover: { backgroundColor: morning.background },
  selected: { backgroundColor: morning.selected },
  link: { marginHorizontal: 8, paddingHorizontal: 9, gap: 9 },
  railLink: { marginHorizontal: 10, justifyContent: 'center' },
  dot: { position: 'absolute', top: 4, right: 6, width: 6, height: 6, borderRadius: 3, backgroundColor: morning.accent },
  label: { ...geist(), color: morning.text, lineHeight: 21, flex: 1 },
  active: { ...geist(525) },
  badge: { backgroundColor: morning.badge, borderRadius: 9, paddingHorizontal: 5, minWidth: 18, minHeight: 18, alignItems: 'center', justifyContent: 'center' },
  number: { ...geist(525), fontSize: 11.5, lineHeight: 15, color: morning.text },
  section: { marginTop: 14 },
  historyHeader: { alignItems: 'center', paddingLeft: 9 },
  railActions: { alignItems: 'center' },
  running: { width: 6, height: 6, borderRadius: 3, backgroundColor: morning.accent },
  empty: { ...geist(), color: morning.muted, marginHorizontal: 17, marginTop: 6 },
  group: { flexDirection: 'row', alignItems: 'stretch', marginHorizontal: 8 },
  disclosure: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingLeft: 9, gap: 6 },
  groupTitle: { ...geist(525), color: morning.muted, lineHeight: 20, flexShrink: 1 },
  current: { color: morning.text },
  action: { justifyContent: 'center' },
  footer: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, gap: 2, marginTop: 6 },
  railFooter: { flexDirection: 'column-reverse', paddingVertical: 6 },
  desktopFooter: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: morning.line },
  profile: { minWidth: 44, gap: 7, paddingLeft: 5 }
})
