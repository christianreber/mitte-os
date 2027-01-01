import { Slot, usePathname } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native'

import { useConversations } from '@/data/use-conversations'
import { useWorkspace } from '@/data/workspace'
import { webAreas } from '@/screens/more'
import { colors, spacing } from '@/theme/tokens'

import { Avatar } from './avatar'
import { IconButton } from './button'
import { Icon } from './icon'
import type { IconName } from './icon-names'
import { Badge, Row } from './list'
import { openLink } from './open-link'
import { ProjectNavigation } from './project-tree'
import { T } from './text'

const areas: { label: string; icon: IconName; href: '/home' | '/tasks' | '/questions' | '/messages' | '/members'; match: RegExp }[] = [
  { label: 'Start', icon: 'home', href: '/home', match: /^\/home/ },
  { label: 'Aufgaben', icon: 'tasks', href: '/tasks', match: /^\/task/ },
  { label: 'Diskussionen', icon: 'discussions', href: '/questions', match: /^\/(question|closed)/ },
  { label: 'Nachrichten', icon: 'messages', href: '/messages', match: /^\/messages/ },
  { label: 'Mitglieder', icon: 'members', href: '/members', match: /^\/members/ }
]

export function AppNavigator() {
  const path = usePathname()
  const { width } = useWindowDimensions()
  const { profile, offline, data } = useWorkspace()
  const inProject = profile.projektprobe && (
    data.fragen.some(q => q.projekt && path === '/question/' + q.id) ||
    (profile.projektprobe.workshop && data.aufgaben.some(t => t.projekt && path === '/task/' + t.id))
  )
  // Remembers where the menu was opened, so every navigation closes it.
  const [openedAt, setOpenedAt] = useState<string | null>(null)
  const unread = useConversations().reduce((sum, room) => sum + room.unread.length, 0)
  const wide = width >= 820
  const open = openedAt === path
  const navigation = (
    <View role="navigation" aria-label="Hauptnavigation" style={[styles.sidebar, profile.projektprobe && styles.projectSidebar, !wide && styles.drawer]}>
      <T variant="heading" style={styles.brand}>MITTE OS</T>
      <ScrollView keyboardShouldPersistTaps="handled">
        {areas.map(area => (
          <Row
            key={area.href} compact title={area.label} href={area.href} selected={!inProject && area.match.test(path)} leading={<Icon name={area.icon} />}
            trailing={area.icon === 'messages' ? <Badge count={unread} /> : undefined}
          />
        ))}
        {profile.projektprobe && <ProjectNavigation sidebar />}
        <T variant="small" muted style={styles.group}>Weitere Bereiche</T>
        {webAreas.filter(area => !profile.projektprobe || !['projects','teams'].includes(area.icon)).map(area => <Row key={area.path} compact title={area.label} leading={<Icon name={area.icon} />} onPress={() => { void openLink(area.path) }} />)}
      </ScrollView>
      <Row compact title={profile.name} lines={1} href="/account" selected={path === '/account'} leading={<Avatar name={profile.name} size={26} />} />
    </View>
  )
  return (
    <View style={[styles.shell, !wide && styles.column]}>
      {wide ? navigation : (
        <View style={styles.bar}>
          <IconButton label={open ? 'Menü schließen' : 'Menü öffnen'} icon={open ? 'close' : 'more'} onPress={() => setOpenedAt(open ? null : path)} />
          <T variant="label" style={styles.space}>MITTE OS</T>
          <Badge count={unread} />
        </View>
      )}
      <View role="main" style={styles.main}>
        {offline && <View role="status" style={styles.offline}><T variant="small">Der Dienst ist nicht erreichbar. Du siehst den letzten Stand.</T></View>}
        <Slot />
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
  sidebar: { width: 236, padding: spacing.sm, backgroundColor: colors.sidebar, borderRightWidth: 1, borderRightColor: colors.line, overflow: 'scroll' },
  projectSidebar: { width: 276 },
  drawer: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 280 },
  backdrop: { position: 'absolute', inset: 0, backgroundColor: colors.overlay },
  brand: { padding: spacing.md },
  group: { paddingHorizontal: spacing.md, paddingTop: spacing.lg, paddingBottom: spacing.xs },
  space: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, height: 48, paddingHorizontal: spacing.md, backgroundColor: colors.sidebar, borderBottomWidth: 1, borderBottomColor: colors.line },
  main: { flex: 1, minWidth: 0, minHeight: 0 },
  offline: { padding: spacing.sm, alignItems: 'center', backgroundColor: '#f3dfd2' }
})
