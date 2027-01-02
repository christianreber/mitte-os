import { router, type ErrorBoundaryProps } from 'expo-router'
import * as SplashScreen from 'expo-splash-screen'
import { useEffect, useState } from 'react'
import { ScrollView, StyleSheet } from 'react-native'

import { synchronize } from '@/data/workspace'
import { colors, spacing } from '@/theme/tokens'

import { Button } from './button'
import { T } from './text'

// Exception messages, stack traces and paths may contain private content.
// Recovery must work even when no member or navigation tree is available.
function Recovery({ retry, screen }: Pick<ErrorBoundaryProps, 'retry'> & { screen?: boolean }) {
  const [busy, setBusy] = useState(false)
  useEffect(() => { void SplashScreen.hideAsync() }, [])
  async function recover() {
    if (busy) return
    setBusy(true)
    try {
      if (screen) await synchronize(true)
      await retry()
    } finally {
      setBusy(false)
    }
  }
  return <ScrollView contentContainerStyle={styles.center}>
    <T role="alert" variant="heading">Diese Ansicht konnte nicht angezeigt werden.</T>
    <Button label="Erneut versuchen" busy={busy} onPress={recover} />
    {screen && <>
      <Button label="Zur Startseite" variant="secondary" onPress={() => router.replace('/home')} />
      <T muted>Du kannst den Fehler beschreiben. Erst wenn du das Ticket erstellst, sehen es alle Mitglieder.</T>
      <Button label="Fehlerbericht vorbereiten" variant="plain"
        onPress={() => router.replace({ pathname: '/support/new', params: { report: 'screen' } })} />
    </>}
  </ScrollView>
}

export function ScreenRecovery({ retry }: ErrorBoundaryProps) {
  return <Recovery retry={retry} screen />
}

export function AppRecovery({ retry }: ErrorBoundaryProps) {
  return <Recovery retry={retry} />
}

const styles = StyleSheet.create({
  center: { flexGrow: 1, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, gap: spacing.md }
})
