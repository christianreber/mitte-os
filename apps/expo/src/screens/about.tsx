import Constants from 'expo-constants'
import { useState } from 'react'

import { Button } from '@/components/button'
import { Row, Section } from '@/components/list'
import { openLink } from '@/components/open-link'
import { Page } from '@/components/page'
import { T } from '@/components/text'

type Update = { number: string; date?: string; current: boolean; items: string[] }
const updates: Update[] = Constants.expoConfig?.extra?.updates ?? []
export function UpdatesScreen() {
  const [selected, select] = useState(updates.find(entry => entry.current)?.number ?? updates[0]?.number)
  return <Page title="Neuigkeiten">
    {updates.map(update => (
      <Section title={'MITTE OS ' + update.number} key={update.number}>
        <Button label={selected === update.number ? 'Einklappen' : 'Änderungen anzeigen'} variant="plain"
          onPress={() => select(selected === update.number ? '' : update.number)} />
        {selected === update.number && update.items.map((text, index) => <T key={index} style={{ padding: 12 }}>{text}</T>)}
      </Section>
    ))}
    {!updates.length && <T muted>Keine veröffentlichten Neuigkeiten verfügbar.</T>}
  </Page>
}

export function AboutScreen() {
  return <Page title="Über MITTE OS">
    <T>Wir wollen, dass mehr Menschen die Zukunft Deutschlands mitgestalten können. In MITTE OS entwickeln wir gemeinsam Vorschläge, diskutieren und treffen Entscheidungen.</T>
    <Section title="MITTE OS">
      <Row title="Quellcode auf GitHub" onPress={() => openLink('https://github.com/christianreber/mitte-os')} />
      <Row title="Neuigkeiten" href="/updates" />
      <Row title="Bibliothek" href="/library" />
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
