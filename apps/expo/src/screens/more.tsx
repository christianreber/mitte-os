import { Alert, StyleSheet, View } from 'react-native'

import { Avatar } from '@/components/avatar'
import { Icon } from '@/components/icon'
import type { IconName } from '@/components/icon-names'
import { Row, Section } from '@/components/list'
import { showError } from '@/components/notice'
import { NotificationSetting } from '@/components/notification-setting'
import { openLink } from '@/components/open-link'
import { Page } from '@/components/page'
import { T } from '@/components/text'
import { clearDrafts } from '@/data/drafts'
import { signOut } from '@/data/session'
import { useWorkspace } from '@/data/workspace'
import { colors, isWeb, spacing } from '@/theme/tokens'

/** Pages that are not part of this app yet. They open in the existing web app. */
export const webAreas: { label: string; icon: IconName; path: string }[] = [
  { label: 'Abstimmungen', icon: 'poll', path: '/os/abstimmungen' },
  { label: 'Entscheidungen', icon: 'decision', path: '/os/entscheidungen' },
  { label: 'Termine', icon: 'calendar', path: '/os/termine' },
  { label: 'Projekte', icon: 'projects', path: '/os/projekte' },
  { label: 'Teams', icon: 'teams', path: '/os/teams' },
  { label: 'Bibliothek', icon: 'knowledge', path: '/os/wissen' }
]
const arrow = <Icon name="next" size={14} color={colors.textMuted} />

export function MoreScreen() {
  const { profile, offline } = useWorkspace()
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
  return (
    <Page title={isWeb ? 'Konto' : 'Mehr'} large>
      <View style={styles.profile}>
        <Avatar name={profile.name} size={56} />
        <View style={styles.names}><T variant="heading">{profile.name}</T><T variant="small" muted>{profile.mail}</T></View>
      </View>
      {offline && <T variant="small" color={colors.warning}>Der Dienst ist nicht erreichbar. Du siehst den letzten Stand.</T>}
      {!isWeb && (
        <Section title="Arbeitsbereich">
          <Row title="Mitglieder" leading={<Icon name="members" />} trailing={arrow} href="/members" />
          {profile.projektprobe && <>
            <Row title="Projekte" leading={<Icon name="projects" />} trailing={arrow} href="/projects" />
            <Row title="Teams" leading={<Icon name="teams" />} trailing={arrow} href="/team-rooms" />
          </>}
          {webAreas.filter(area => !profile.projektprobe || !['projects','teams'].includes(area.icon)).map(area => <Row key={area.path} title={area.label} leading={<Icon name={area.icon} />} trailing={<Icon name="link" size={16} color={colors.textMuted} />} onPress={() => { void openLink(area.path) }} />)}
        </Section>
      )}
      <Section title="Konto">
        <Row title="Profil und Sicherheit" leading={<Icon name="settings" />} trailing={<Icon name="link" size={16} color={colors.textMuted} />} onPress={() => { void openLink('/os/konto/sicherheit') }} />
        <NotificationSetting />
        <Row title="Abmelden" leading={<Icon name="signOut" />} onPress={confirmLeave} />
      </Section>
    </Page>
  )
}
const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  names: { flex: 1 }
})
