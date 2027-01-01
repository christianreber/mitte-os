import { usePathname } from 'expo-router'
import type { ComponentProps, ReactNode } from 'react'
import { Alert, ScrollView, StyleSheet, View } from 'react-native'

import { clearDrafts } from '@/data/drafts'
import { signOut } from '@/data/session'
import { useWorkspace } from '@/data/workspace'
import { applicationRestriction } from '@/domain/applications'
import { morning, useMorning } from '@/theme/morning'
import { colors, desktopLayout, isWeb, spacing, useDensity } from '@/theme/tokens'

import { Icon } from './icon'
import type { IconName } from './icon-names'
import { Row } from './list'
import { MorningIcon } from './morning-icon'
import { showError } from './notice'
import { openLink } from './open-link'
import { Page } from './page'
import { T } from './text'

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

export function AccountLinks({ inline = false }: { inline?: boolean }) {
  const { profile } = useWorkspace()
  const path = usePathname()
  const { compact } = useDensity()
  const iconSize = compact ? desktopLayout.navIcon : 17
  const compactRow = compact || !inline
  function link(label: string, icon: IconName, href: string, selected = path === href) {
    return <Row compact={compactRow} title={label} href={href} selected={!inline && selected}
      leading={<Icon name={icon} size={iconSize} color={!inline && selected ? colors.accent : colors.textMuted} />}
      trailing={inline && <MorningIcon name="next" size={14} color={morning.muted} />} />
  }
  return (
    <View role="navigation" aria-label="Kontonavigation" style={styles.links}>
      {link('Mein Profil', 'account', '/account/profile', path === '/account' || path === '/account/profile')}
      {link('Benachrichtigungen', 'messages', '/account/notifications')}
      {link('Sicherheit', 'security', '/account/security')}
      {profile.staging && !profile.testbetrieb && !profile.terminTestpost && (
        <Row compact={compactRow} title="Verbundene KI-Apps" leading={<Icon name="link" size={iconSize} color={colors.textMuted} />}
          onPress={() => openLink('/os/verbindungen')} />
      )}
      <View style={styles.divider} />
      {!applicationRestriction(profile) && link('Bewerbungen', 'members', '/applications', path.startsWith('/applications'))}
      {profile.verwaltung && link('Verwaltung', 'settings', '/account/admin', /^\/account\/(admin|members|review|approval)/.test(path))}
      {link('Feedback', 'discussions', '/support', path.startsWith('/support'))}
      {link('Neuigkeiten', 'document', '/updates')}
      {link('Über MITTE OS', 'warning', '/about')}
      <Row compact={compactRow} title="Abmelden" leading={<Icon name="signOut" size={iconSize} color={colors.textMuted} />} onPress={confirmLeave} />
    </View>
  )
}

/** Keep the screen mounted across a fold, including unsaved edits and confirmation steps. */
export function AccountLayout({ children }: { children: ReactNode }) {
  const { compact, split } = useMorning()
  return (
    <View style={styles.layout}>
      {split && (
        <View style={[styles.rail, compact && { width: desktopLayout.sidebar }]}>
          <ScrollView contentContainerStyle={styles.menu} keyboardShouldPersistTaps="handled">
            <T variant="heading" role="heading" aria-level={2} style={styles.title}>Mein Konto</T>
            <AccountLinks />
          </ScrollView>
        </View>
      )}
      <View style={styles.main}>{children}</View>
    </View>
  )
}

export function AccountPage(props: ComponentProps<typeof Page>) {
  return <AccountLayout><Page {...props} /></AccountLayout>
}

const styles = StyleSheet.create({
  layout: { flexDirection: 'row', flex: 1, minHeight: 0 },
  main: { flex: 1, minWidth: 0, minHeight: 0 },
  rail: { width: 218, backgroundColor: morning.sidebar, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: morning.line },
  title: { paddingHorizontal: spacing.sm, paddingBottom: spacing.lg },
  menu: { paddingHorizontal: spacing.sm, paddingVertical: spacing.lg },
  links: { gap: 2 },
  divider: { height: spacing.sm }
})
