import * as WebBrowser from 'expo-web-browser'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { webUrl } from '@/data/config'
import { colors, isWeb, radius, spacing } from '@/theme/tokens'

import { Anchor } from './anchor'
import { Button } from './button'
import { showError } from './notice'
import { T } from './text'

/** Service-owned pages and files need the browser's own session. Never add an access token. */
export function openServicePage(path: '/verwaltung' | `/api/${string}` | `/os/konferenz/${string}`) {
  if (isWeb) window.open(path, '_blank', 'noopener,noreferrer')
  else void WebBrowser.openBrowserAsync(webUrl(path)).catch(() => showError('Der Browser konnte nicht geöffnet werden.'))
}

export function LoadingState({ error, reload }: { error?: string; reload: () => void }) {
  if (!error) return <T muted role="status">Wird geladen …</T>
  return <><T role="alert" color={colors.warning}>{error}</T><Button label="Erneut versuchen" variant="plain" onPress={reload} /></>
}

export function Review({ children, confirm, busy, onCancel, onConfirm }: {
  children: ReactNode; confirm: string; busy: boolean; onCancel: () => void; onConfirm: () => void
}) {
  return (
    <Anchor active>
      <View style={styles.review}>
        {children}
        <View style={styles.row}>
          <Button label="Zurück" variant="secondary" disabled={busy} onPress={onCancel} />
          <Button label={confirm} busy={busy} onPress={onConfirm} />
        </View>
      </View>
    </Anchor>
  )
}

const styles = StyleSheet.create({
  review: { gap: spacing.md, padding: spacing.md, backgroundColor: colors.muted, borderRadius: radius.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }
})
