import { Alert, StyleSheet, View } from 'react-native'

import { Avatar } from '@/components/avatar'
import { Icon } from '@/components/icon'
import type { IconName } from '@/components/icon-names'
import { Row, Section } from '@/components/list'
import { showError } from '@/components/notice'
import { NotificationSetting } from '@/components/notification-setting'
import { Page } from '@/components/page'
import { T } from '@/components/text'
import { applicationRestriction } from '@/domain/applications'
import { clearDrafts } from '@/data/drafts'
import { signOut } from '@/data/session'
import { useWorkspace } from '@/data/workspace'
import { colors, isWeb, spacing } from '@/theme/tokens'

export const extraAreas: { label: string; icon: IconName; href: string }[] = [
  { label: 'Abstimmungen', icon: 'poll', href: '/polls' },
  { label: 'Entscheidungen', icon: 'decision', href: '/decisions' },
  { label: 'Termine', icon: 'calendar', href: '/events' },
  { label: 'Teams', icon: 'teams', href: '/team' },
  { label: 'Bibliothek', icon: 'knowledge', href: '/library' },
  { label: 'Gespeichert', icon: 'document', href: '/saved' }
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
          <Row title="Suche" leading={<Icon name="search" />} trailing={arrow} href="/search" />
          <Row title="Posteingang" leading={<Icon name="bell" />} trailing={arrow} href="/inbox" />
          <Row title="Mitglieder" leading={<Icon name="members" />} trailing={arrow} href="/members" />
          <Row title="Projekte" leading={<Icon name="projects" />} trailing={arrow} href="/projects" />
          {extraAreas.map(area => <Row key={area.href} title={area.label} leading={<Icon name={area.icon} />} trailing={arrow} href={area.href} />)}
        </Section>
      )}
      <Section title="Konto">
        <Row title="Mein Profil" leading={<Icon name="account" />} href="/account/profile" trailing={arrow} />
        <Row title="Sicherheit" leading={<Icon name="settings" />} href="/account/security" trailing={arrow} />
        <Row title="Benachrichtigungen" leading={<Icon name="bell" />} href="/account/notifications" trailing={arrow} />
        {!applicationRestriction(profile) && <Row title="Bewerbungen" leading={<Icon name="members" />} href="/applications" trailing={arrow} />}
        {profile.verwaltung && <Row title="Verwaltung" leading={<Icon name="settings" />} href="/account/admin" trailing={arrow} />}
        <NotificationSetting />
      </Section>
      <Section title="MITTE OS">
        <Row title="Feedback" href="/support" trailing={arrow} />
        <Row title="Neuigkeiten" href="/updates" trailing={arrow} />
        <Row title="Info" href="/about" trailing={arrow} />
        <Row title="Abmelden" leading={<Icon name="signOut" />} onPress={confirmLeave} />
      </Section>
    </Page>
  )
}
const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  names: { flex: 1 }
})
