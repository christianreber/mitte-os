import { StyleSheet, View } from 'react-native'

import { AccountLinks } from '@/components/account-layout'
import { Avatar } from '@/components/avatar'
import { Icon } from '@/components/icon'
import type { IconName } from '@/components/icon-names'
import { Row, Section } from '@/components/list'
import { NotificationSetting } from '@/components/notification-setting'
import { Page } from '@/components/page'
import { T } from '@/components/text'
import { useWorkspace } from '@/data/workspace'
import { colors, isWeb, spacing } from '@/theme/tokens'

import { ProfileScreen } from './account'

export const extraAreas: { label: string; icon: IconName; href: string }[] = [
  { label: 'Abstimmungen', icon: 'poll', href: '/polls' },
  { label: 'Entscheidungen', icon: 'decision', href: '/decisions' },
  { label: 'Termine', icon: 'calendar', href: '/events' },
  { label: 'Teams', icon: 'teams', href: '/team' },
  { label: 'Dokumentation', icon: 'knowledge', href: '/library' },
  { label: 'Gespeichert', icon: 'document', href: '/saved' }
]
const arrow = <Icon name="next" size={14} color={colors.textMuted} />

export function MoreScreen() {
  const { profile, offline, data } = useWorkspace()
  if (isWeb && data.konten.some(entry => entry.konto === profile.id)) return <ProfileScreen />
  return (
    <Page title={isWeb ? 'Konto' : 'Mehr'} large>
      <View style={styles.profile}>
        <Avatar morning name={profile.name} size={56} />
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
      <AccountLinks inline />
      <NotificationSetting />
    </Page>
  )
}
const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  names: { flex: 1 }
})
