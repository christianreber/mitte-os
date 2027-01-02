import { Link, usePathname, type Href } from 'expo-router'
import { useEffect, useState } from 'react'
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

import { clearDrafts } from '@/data/drafts'
import { signOut } from '@/data/session'
import { useSelection } from '@/data/workspace'
import { preloadSettings } from '@/screens/on-demand'
import { geist, morning, useMorning } from '@/theme/morning'
import { desktopLayout, isWeb } from '@/theme/tokens'

import { Icon } from './icon'
import type { IconName } from './icon-names'
import { showError } from './notice'
import { openLink } from './open-link'

async function leave() {
  if (!await signOut()) return showError('Abmelden fehlgeschlagen. Bitte prüfe die Verbindung.')
  clearDrafts()
}

function confirmLeave() {
  if (isWeb) return void leave()
  Alert.alert('Abmelden?', 'Nicht gesendete Entwürfe gehen dabei verloren.', [
    { text: 'Abbrechen', style: 'cancel' }, { text: 'Abmelden', style: 'destructive', onPress: () => { void leave() } }
  ])
}

type ItemProps = { label: string; icon: IconName; href?: Href; selected?: boolean; onPress?: () => void }

function Item({ label, icon, href, selected, onPress }: ItemProps) {
  const { compact, target, type } = useMorning()
  const [hovered, setHovered] = useState(false)
  const content = (
    <Pressable accessibilityRole={href ? 'link' : 'button'} accessibilityLabel={label} aria-current={selected ? 'page' : undefined}
      onPress={onPress} onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
      style={StyleSheet.flatten([styles.item, { minHeight: target }, hovered && styles.hovered, selected && styles.selected])}>
      <Icon name={icon} size={compact ? desktopLayout.navIcon : 19} color={morning.muted} />
      <Text numberOfLines={1} style={[styles.label, { fontSize: compact ? type.nav : 16 }]}>{label}</Text>
    </Pressable>
  )
  return href ? <Link href={href} asChild>{content}</Link> : content
}

/** Opens from the sidebar. On native phones the same entries are part of the account tab. */
export function AccountMenu({ close, download }: { close?: () => void; download?: () => void }) {
  const path = usePathname()
  useEffect(preloadSettings, [])
  const connections = useSelection(({ profile }) => profile.staging && !profile.testbetrieb && !profile.terminTestpost)
  const menu = (
    <View role="navigation" aria-label="Einstellungen" style={styles.menu}>
      <Item label="Mein Profil" icon="account" href="/account/profile" selected={path === '/account' || path === '/account/profile'} onPress={close} />
      <Item label="Benachrichtigungen" icon="bell" href="/account/notifications" selected={path === '/account/notifications'} onPress={close} />
      <Item label="Sicherheit" icon="lock" href="/account/security" selected={path === '/account/security'} onPress={close} />
      {connections && <Item label="Verbundene KI-Apps" icon="link" onPress={() => { close?.(); void openLink('/os/verbindungen') }} />}
      <Item label="Feedback" icon="chat" href="/support" selected={path.startsWith('/support')} onPress={close} />
      <Item label="Neuigkeiten" icon="document" href="/updates" selected={path === '/updates'} onPress={close} />
      {download && <Item label="Mitte App laden" icon="download" onPress={download} />}
      <Item label="Über MITTE OS" icon="warning" href="/about" selected={path === '/about'} onPress={close} />
      <Item label="Abmelden" icon="signOut" onPress={() => { close?.(); confirmLeave() }} />
    </View>
  )
  return close ? <ScrollView style={styles.scroll}>{menu}</ScrollView> : menu
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, minHeight: 0 },
  menu: { padding: 6, gap: 1 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, borderRadius: 8 },
  hovered: { backgroundColor: morning.sidebar },
  selected: { backgroundColor: morning.selected },
  label: { ...geist(), color: morning.text, flex: 1 }
})
