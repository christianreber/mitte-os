import { router, Slot, usePathname } from 'expo-router'
import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'

import { useConversations } from '@/data/use-conversations'
import { useWorkspace } from '@/data/workspace'
import { applicationRestriction } from '@/domain/applications'
import { inbox } from '@/domain/discovery'
import { extraAreas } from '@/screens/more'
import { colors, sidebarWidthThreshold, spacing } from '@/theme/tokens'

import { Avatar } from './avatar'
import { IconButton } from './button'
import { ConversationList, splitMessagesAt } from './chat/conversation-list'
import { Icon } from './icon'
import type { IconName } from './icon-names'
import { Badge, Row } from './list'
import { T } from './text'

const areas: { label: string; icon: IconName; href: string; match: RegExp }[] = [
  { label: 'Start', icon: 'home', href: '/home', match: /^\/home/ },
  { label: 'Posteingang', icon: 'bell', href: '/inbox', match: /^\/inbox/ },
  { label: 'Suche', icon: 'search', href: '/search', match: /^\/search/ },
  { label: 'Aufgaben', icon: 'tasks', href: '/tasks', match: /^\/task/ },
  { label: 'Diskussionen', icon: 'discussions', href: '/questions', match: /^\/(question|closed)/ },
  { label: 'Nachrichten', icon: 'messages', href: '/messages', match: /^\/messages/ },
  { label: 'Projekte', icon: 'projects', href: '/projects', match: /^\/project/ },
  { label: 'Mitglieder', icon: 'members', href: '/members', match: /^\/members/ }
]

export function AppNavigator() {
  const path = usePathname()
  const { width } = useWindowDimensions()
  const { profile, offline, data } = useWorkspace()
  // Remembers where the menu was opened, so every navigation closes it.
  const [openedAt, setOpenedAt] = useState<string | null>(null)
  const unread = useConversations().reduce((sum, room) => sum + room.unread.length, 0)
  const alerts = inbox(profile, data).length
  const wide = width >= sidebarWidthThreshold
  const open = openedAt === path
  function closeMenu() {
    if (openedAt !== null) setOpenedAt(null)
  }
  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpenedAt(null)
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !event.shiftKey && !event.altKey) {
        event.preventDefault()
        if (path !== '/search') router.push('/search')
      }
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  }, [path])
  const navigation = (
    <View role="navigation" aria-label="Hauptnavigation" style={[styles.sidebar, !wide && styles.drawer]}>
      <T variant="heading" style={styles.brand}>MITTE OS</T>
      <ScrollView>
        {areas.map(area => (
          <Row
            key={area.href} onPress={closeMenu} compact title={area.label} href={area.href} selected={area.match.test(path)} leading={<Icon name={area.icon} />}
            trailing={area.icon === 'messages' ? <Badge count={unread} /> : area.icon === 'bell' ? <Badge count={alerts} /> : undefined}
          />
        ))}
        <T variant="small" muted style={styles.group}>Weitere Bereiche</T>
        {extraAreas.map(area => (
          <Row key={area.href} onPress={closeMenu} compact title={area.label} leading={<Icon name={area.icon} />} href={area.href}
            selected={path === area.href || path.startsWith(area.href + '/')} />
        ))}
        {!applicationRestriction(profile) && <Row title="Bewerbungen" onPress={closeMenu} compact leading={<Icon name="members" />} href="/applications" selected={path.startsWith('/applications')} />}
      </ScrollView>
      <Row compact onPress={closeMenu} title={profile.name} lines={1} href="/account" selected={path.startsWith('/account')} leading={<Avatar name={profile.name} size={26} />} />
    </View>
  )
  return (
    <View style={[styles.shell, !wide && styles.column]}>
      {wide ? navigation : (
        <View style={styles.bar}>
          <IconButton label={open ? 'Menü schließen' : 'Menü öffnen'} icon={open ? 'close' : 'more'} onPress={() => setOpenedAt(open ? null : path)} />
          <T variant="label" style={styles.space}>MITTE OS</T>
          <IconButton label="Posteingang" icon="bell" onPress={() => router.push('/inbox')} />
          <Badge count={alerts} />
          <IconButton label="Suche" icon="search" onPress={() => router.push('/search')} />
        </View>
      )}
      <View role="main" style={styles.main}>
        {offline && <View role="status" style={styles.offline}><T variant="small">Der Dienst ist nicht erreichbar. Du siehst den letzten Stand.</T></View>}
        <View style={styles.shell}>
          {width >= splitMessagesAt && (path === '/messages' || path.startsWith('/messages/')) && <ConversationList />}
          <View style={styles.main}><Slot /></View>
        </View>
      </View>
      {!wide && open && (
        <>
          <Pressable aria-label="Menü schließen" style={styles.backdrop} onPress={() => setOpenedAt(null)} />
          {navigation}
        </>
      )}
    </View>
  )
}
const styles = StyleSheet.create({
  shell: { flex: 1, flexDirection: 'row' },
  column: { flexDirection: 'column' },
  sidebar: { width: 236, padding: spacing.sm, backgroundColor: colors.sidebar, borderRightWidth: 1, borderRightColor: colors.line, overflow: 'hidden' },
  drawer: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 280 },
  backdrop: { position: 'absolute', inset: 0, backgroundColor: colors.overlay },
  brand: { padding: spacing.md },
  group: { paddingHorizontal: spacing.md, paddingTop: spacing.lg, paddingBottom: spacing.xs },
  space: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, height: 48, paddingHorizontal: spacing.md, backgroundColor: colors.sidebar, borderBottomWidth: 1, borderBottomColor: colors.line },
  main: { flex: 1, minWidth: 0, minHeight: 0 },
  offline: { padding: spacing.sm, alignItems: 'center', backgroundColor: colors.warningSoft }
})
