import '@/theme/global.css'

import * as SplashScreen from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { ActivityIndicator, StyleSheet, View } from 'react-native'

import { AppNavigator } from '@/components/app-navigator'
import { Button } from '@/components/button'
import { NoticeHost } from '@/components/notice'
import { Providers } from '@/components/providers'
import { ScreenRecovery } from '@/components/recovery'
import { T } from '@/components/text'
import { WorkspaceAlerts } from '@/components/workspace-alerts'
import { noteActivity, refreshNow, usePolling } from '@/data/polling'
import { Presence } from '@/data/presence'
import { useWorkspaceState } from '@/data/workspace'
import { ConsentScreen } from '@/screens/on-demand'
import { SignInScreen } from '@/screens/sign-in'
import { colors, spacing } from '@/theme/tokens'
import { useMorningFonts } from '@/theme/use-fonts'

void SplashScreen.preventAutoHideAsync()

/** Links to a detail screen still get the tabs as the place to go back to. */
export const unstable_settings = { anchor: '(tabs)', screenErrorBoundary: ScreenRecovery }
export { AppRecovery as ErrorBoundary } from '@/components/recovery'

export default function RootLayout() {
  const workspace = useWorkspaceState()
  const fontsReady = useMorningFonts()
  usePolling(workspace.phase)
  useEffect(() => { if (fontsReady && workspace.phase !== 'loading') void SplashScreen.hideAsync() }, [fontsReady, workspace.phase])
  if (!fontsReady) return null
  return (
    <Providers>
      <StatusBar style="dark" />
      <View style={styles.root} onTouchStart={noteActivity}>
        {workspace.phase === 'loading' && <View style={styles.center}><ActivityIndicator color={colors.accent} /></View>}
        {workspace.phase === 'unreachable' && (
          <View style={styles.center}>
            <T>Der Arbeitsbereich konnte nicht geladen werden.</T>
            <T muted>Bitte prüfe die Verbindung.</T>
            <Button label="Erneut versuchen" onPress={refreshNow} />
          </View>
        )}
        {workspace.phase === 'signedOut' && <SignInScreen />}
        {workspace.phase === 'consent' && <ConsentScreen account={workspace.account} />}
        {workspace.phase === 'ready' && (
          <Presence key={workspace.profile.id} account={workspace.profile.id}>
            <AppNavigator />
            <NoticeHost />
            <WorkspaceAlerts />
          </Presence>
        )}
      </View>
    </Providers>
  )
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl }
})
