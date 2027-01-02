import Constants from 'expo-constants'
import { StyleSheet, View } from 'react-native'

import { Button } from '@/components/button'
import { Row, Section } from '@/components/list'
import { openLink } from '@/components/open-link'
import { Page } from '@/components/page'
import { filmUrl, ReleaseFilm, type Film } from '@/components/release-film'
import { T } from '@/components/text'
import { georgia, morning } from '@/theme/morning'
import { isWeb, spacing } from '@/theme/tokens'

type Change = { text: string; account: string; name: string; sources: string[] }
type Update = { number: string; date?: string; film?: Film; items: Change[] }
const updates: Update[] = Constants.expoConfig?.extra?.updates ?? []
const repository = 'https://github.com/christianreber/mitte-os/'

function SourceLink({ label, url }: { label: string; url: string }) {
  return <T variant="small" muted role="link" tabIndex={0} {...(isWeb && { href: url, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } })}
    onPress={isWeb ? undefined : () => openLink(url)} style={styles.link}>{label}</T>
}

function sourceLabel(path: string) {
  if (path.startsWith('pull/')) return 'PR #' + path.slice(5)
  return path.startsWith('commit/') ? path.slice(7, 14) : 'Anleitung'
}

export function UpdatesScreen() {
  return <Page title="Neuigkeiten">
    {updates.map(({ number, date, film, items }) => (
      <View key={number} style={styles.release}>
        <View style={styles.line}>
          <T role="heading" aria-level={2} style={styles.title}>{'v' + number}</T>
          {!!date && <T variant="small" muted style={styles.flex}>
            {new Date(date + 'T12:00:00').toLocaleDateString('de-DE', { dateStyle: 'long' })}
          </T>}
          {film && <SourceLink label="Auf YouTube ansehen" url={filmUrl(film.id)} />}
        </View>
        {film && <ReleaseFilm film={film} />}
        <View>
          {items.map((item, index) => (
            <View key={index} style={styles.change}>
              <T>{item.text}</T>
              <View style={styles.sources}>
                <SourceLink label={item.name} url={'https://github.com/' + item.account} />
                {item.sources.map(path => <SourceLink key={path} label={sourceLabel(path)} url={repository + path} />)}
              </View>
            </View>
          ))}
        </View>
      </View>
    ))}
    {!updates.length && <T muted>Keine veröffentlichten Neuigkeiten verfügbar.</T>}
    <View style={styles.line}>
      <Button variant="plain" icon="link" label="Alle Änderungen auf GitHub ansehen" onPress={() => openLink(repository + 'commits/main/')} />
    </View>
  </Page>
}

export function AboutScreen() {
  return <Page title="Über MITTE OS">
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
  </Page>
}

const styles = StyleSheet.create({
  release: { gap: spacing.md, paddingBottom: spacing.xl },
  line: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'baseline' },
  flex: { flex: 1, minWidth: 0 },
  title: { ...georgia(), fontSize: 24, lineHeight: 30, letterSpacing: -0.5 },
  change: { gap: 2, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: morning.line },
  sources: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md },
  link: { textDecorationLine: 'underline', textDecorationColor: morning.line }
})
