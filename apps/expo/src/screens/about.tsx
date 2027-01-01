import Constants from 'expo-constants'
import { useState } from 'react'

import { StyleSheet, View } from 'react-native'

import { AccountPage } from '@/components/account-layout'
import { Button } from '@/components/button'
import { Row, Section } from '@/components/list'
import { MorningIcon } from '@/components/morning-icon'
import { openLink } from '@/components/open-link'
import { Photo } from '@/components/photo'
import { T } from '@/components/text'
import { webUrl } from '@/data/config'
import { georgia, morning, useMorning } from '@/theme/morning'
import { radius, spacing } from '@/theme/tokens'

type Update = { number: string; date?: string; current: boolean; items: string[] }
const updates: Update[] = Constants.expoConfig?.extra?.updates ?? []
export function UpdatesScreen() {
  const { phone } = useMorning()
  const [selected, select] = useState(updates.find(entry => entry.current)?.number ?? updates[0]?.number)
  const [illustration, showIllustration] = useState(true)
  return <AccountPage title="Neuigkeiten">
    {updates.map(update => {
      const active = selected === update.number
      const date = update.date && new Date(update.date + 'T12:00:00').toLocaleDateString('de-DE', { dateStyle: 'long' })
      return (
        <View key={update.number} style={styles.release}>
          <View style={styles.line}>
            <MorningIcon name="history" size={16} color={morning.muted} />
            <T variant="small" muted style={styles.flex}>{date ? date + ' · ' : ''}v{update.number}</T>
            <Button label={active ? 'Einklappen' : 'Änderungen anzeigen'} variant="plain" aria-expanded={active}
              onPress={() => select(active ? '' : update.number)} />
          </View>
          {active && <>
            <T role="heading" aria-level={2} style={styles.title}>Neu in MITTE OS</T>
            {illustration && <Photo source={webUrl('/medien/morgen.webp')} onError={() => showIllustration(false)}
              style={[styles.landscape, { aspectRatio: phone ? 2 : 3.5 }]} />}
            {update.items.map((text, index) => (
              <View key={index} style={styles.change}>
                <MorningIcon name="document" size={16} color={morning.accent} />
                <T style={styles.flex}>{text}</T>
              </View>
            ))}
          </>}
        </View>
      )
    })}
    {!updates.length && <T muted>Keine veröffentlichten Neuigkeiten verfügbar.</T>}
    <View style={styles.line}>
      <Button variant="plain" icon="link" label="Änderungen auf GitHub ansehen" onPress={() => openLink('https://github.com/christianreber/mitte-os/commits/main/')} />
    </View>
  </AccountPage>
}

export function AboutScreen() {
  return <AccountPage title="Über MITTE OS">
    <T>Wir wollen, dass mehr Menschen die Zukunft Deutschlands mitgestalten können. In MITTE OS entwickeln wir gemeinsam Vorschläge, diskutieren und treffen Entscheidungen.</T>
    <Section title="MITTE OS">
      <Row title="Quellcode auf GitHub" onPress={() => openLink('https://github.com/christianreber/mitte-os')} />
      <Row title="Neuigkeiten" href="/updates" />
      <Row title="Dokumentation" href="/library" />
      <Row title="Feedback" href="/support" />
    </Section>
    <Section title="Rechtliches">
      <Row title="Teilnahmeregeln" onPress={() => openLink('/teilnahme/')} />
      <Row title="Datenschutz" onPress={() => openLink('/datenschutz/')} />
      <Row title="Impressum" onPress={() => openLink('/impressum/')} />
      <Row title="Open-Source-Lizenzen im Web" onPress={() => openLink('/os/info?classic=1')} />
    </Section>
  </AccountPage>
}

const styles = StyleSheet.create({
  release: { gap: spacing.sm },
  line: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' },
  flex: { flex: 1, minWidth: 0 },
  title: { ...georgia(), fontSize: 24, lineHeight: 30, letterSpacing: -0.5 },
  landscape: { width: '100%', borderRadius: radius.lg },
  change: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: morning.line }
})
