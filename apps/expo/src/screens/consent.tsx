import { useEffect, useState } from 'react'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { AuthLayout } from '@/components/auth-layout'
import { Wordmark } from '@/components/wordmark'
import { Button } from '@/components/button'
import { Icon } from '@/components/icon'
import { NoticeHost, showError } from '@/components/notice'
import { openLink } from '@/components/open-link'
import { T } from '@/components/text'
import { webUrl } from '@/data/config'
import { giveConsent, loadConsent, signOut } from '@/data/session'
import type { Consent } from '@/data/session'
import type { ConsentAccount } from '@/data/workspace'
import { colors, isWeb, spacing } from '@/theme/tokens'

/** The service refuses all shared content until this account has agreed. */
export function ConsentScreen({ account }: { account: ConsentAccount }) {
  const [consent, setConsent] = useState<Consent | null>(null)
  const [failed, setFailed] = useState(false)
  const [checked, setChecked] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    void loadConsent(account.id).then(result => (result ? setConsent(result) : setFailed(true)))
  }, [account.id])

  async function accept() {
    if (!consent) return
    setBusy(true)
    const ok = await giveConsent(account.id, consent)
    setBusy(false)
    if (!ok) showError('Die Einwilligung konnte nicht gespeichert werden. Bitte versuche es erneut.')
  }
  async function leave() {
    if (await signOut()) { if (isWeb) window.location.assign('/') } else showError('Abmelden fehlgeschlagen. Bitte prüfe die Verbindung.')
  }
  return (
    <SafeAreaView style={styles.page}>
      <AuthLayout>
        <ScrollView contentContainerStyle={styles.content}>
          <Wordmark width={104} />
          <T variant="title" role="heading">Deine Einwilligung</T>
          <T muted>Angemeldet als {account.mail}. Der Arbeitsbereich öffnet sich erst mit deiner Zustimmung.</T>
          {failed ? <T color={colors.badge}>Die Einwilligung konnte nicht geladen werden. Bitte prüfe die Verbindung.</T>
            : !consent ? <ActivityIndicator color={colors.accent} /> : (
              <Pressable role="checkbox" aria-checked={checked} aria-label={consent.wortlaut} onPress={() => setChecked(!checked)} style={styles.choice}>
                <View style={[styles.box, checked && styles.checked]}>{checked && <Icon name="check" size={14} color={colors.onAccent} />}</View>
                <T style={styles.flex}>{consent.wortlaut} Du kannst sie jederzeit unter „Sicherheit“ oder per E-Mail widerrufen.</T>
              </Pressable>
            )}
          <View style={styles.links}>
            <Button variant="plain" label="Teilnahmeregeln" onPress={() => { void openLink(webUrl('/teilnahme/')) }} />
            <Button variant="plain" label="Datenschutz" onPress={() => { void openLink(webUrl('/datenschutz/')) }} />
          </View>
          <Button label="Einwilligen und fortfahren" busy={busy} disabled={!checked || !consent} onPress={() => { void accept() }} />
          <Button variant="secondary" label="Abmelden" onPress={() => { void leave() }} />
        </ScrollView>
      </AuthLayout>
      <NoticeHost />
    </SafeAreaView>
  )
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, justifyContent: 'center', gap: spacing.lg, padding: spacing.xl, width: '100%', maxWidth: 486, alignSelf: 'center' },
  choice: { flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.sm },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: colors.textMuted, alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: colors.text, borderColor: colors.text },
  flex: { flex: 1 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }
})
