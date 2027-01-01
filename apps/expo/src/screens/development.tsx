import { Link } from 'expo-router'
import { useEffect } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'

import { Button } from '@/components/button'
import { Page } from '@/components/page'
import { T } from '@/components/text'
import { WorkspaceHeader } from '@/components/workspace-header'
import { useDevelopment } from '@/data/development'
import { useDevelopmentHistory } from '@/data/development-history'
import { useWorkspace } from '@/data/workspace'
import { isActive, isSessionId } from '@/domain/development'
import { morning } from '@/theme/morning'
import { colors, isWeb, spacing } from '@/theme/tokens'

import { Composer, Overview } from './development-composer'
import { SessionView } from './development-thread'
import { MissingScreen } from './missing'

export function DevelopmentScreen({ id }: { id?: string }) {
  const { profile } = useWorkspace()
  if (!isWeb || profile.development !== true || (id !== undefined && !isSessionId(id))) {
    return <MissingScreen text="Entwicklung ist für dieses Profil nicht verfügbar." />
  }
  return <Workspace key={profile.id + '/' + id} account={profile.id} id={id} />
}

function Workspace({ account, id }: { account: number; id?: string }) {
  const { project, session, busy, offline, failure, denied, retry, submit, reject } = useDevelopment(account, id)
  useDevelopmentHistory(denied || offline ? undefined : project)
  useEffect(() => { document.title = 'Entwicklung · MITTE OS' }, [])
  if (denied) return (
    <Page title="Kein Zugriff">
      <T>Diese Session ist nicht mehr verfügbar oder wurde nicht für dich freigegeben.</T>
      {id && <Link href="/entwicklung"><T color={colors.accent}>Alle Sessions</T></Link>}
    </Page>
  )
  return (
    <View style={styles.fill}>
      {offline && <View role="status" style={styles.banner}>
        <T variant="small" style={styles.shrink}>Verbindung unterbrochen. Der Stand kann veraltet sein.</T>
        <Button label="Erneut versuchen" variant="plain" onPress={retry} />
      </View>}
      {!!failure && <T role="alert" style={styles.banner}>{failure}</T>}
      {!project || (id && !session)
        ? <ActivityIndicator style={styles.fill} color={morning.accent} accessibilityLabel="Sessions laden" />
        : session ? <>
            <WorkspaceHeader title="MITTE OS" />
            <SessionView key={session.reviewGrant ?? session.id} project={project} session={session} submit={submit} busy={busy} reject={reject}
              footer={session.owned && !isActive(session) && session.status !== 'planned'
                ? <Composer project={project} submit={submit} busy={busy} parent={session} /> : null} />
          </>
          : <Overview project={project} submit={submit} busy={busy} />}
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0, minHeight: 0 },
  shrink: { minWidth: 0, flexShrink: 1 },
  banner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, backgroundColor: colors.warningSoft, padding: spacing.sm }
})
