import { useDeferredValue, useState } from 'react'
import { View } from 'react-native'

import { Button } from '@/components/button'
import { Field } from '@/components/form'
import { Empty, Row, Section } from '@/components/list'
import { showError } from '@/components/notice'
import { openLink } from '@/components/open-link'
import { ListPage, Page } from '@/components/page'
import { T } from '@/components/text'
import { useConversations } from '@/data/use-conversations'
import { savePersonal, useWorkspace } from '@/data/workspace'
import { inbox, searchWorkspace, type SearchResult } from '@/domain/discovery'
import { noticeSubject } from '@/domain/notifications'
import { spacing } from '@/theme/tokens'

export function InboxScreen() {
  const { profile, data } = useWorkspace()
  const groups = inbox(profile, data)
  const [saving, setSaving] = useState(false)
  async function mark(ids: string[]) {
    setSaving(true)
    try {
      if (!await savePersonal({ art: 'post', nummern: ids })) showError('Der Lesestatus konnte nicht gespeichert werden.')
    } finally { setSaving(false) }
  }
  return (
    <Page title="Posteingang">
      {groups.length > 0 ? <>
        <Button label="Alle als gelesen markieren" variant="plain" busy={saving} onPress={() => mark(groups.flatMap(g => g.notices.map(n => n.id)))} />
        {groups.map(({ title, notices }) => {
          const first = notices.find(n => n.art === 'erwaehnung') ?? notices[0]!
          const ids = notices.map(n => n.id)
          return (
            <Section key={first.id} title={title}>
              <Row title={noticeSubject(first)} subtitle={ids.length > 1 ? ids.length + ' Hinweise' : undefined}
                onPress={() => { void openLink('/os/' + first.ziel); void mark(ids) }} />
              <Button variant="plain" label="Als gelesen markieren" icon="check" disabled={saving} onPress={() => mark(ids)} />
            </Section>
          )
        })}
      </> : <Empty icon="check" text="Du bist auf dem Laufenden." />}
      <Row title="Benachrichtigungen einstellen" href="/account/notifications" />
    </Page>
  )
}

export function SearchScreen() {
  const { data } = useWorkspace()
  const [query, setQuery] = useState('')
  const term = useDeferredValue(query)
  const rooms = useConversations()
  const results = searchWorkspace(term, data, rooms)
  return (
    <ListPage<SearchResult> title="Suche" data={results} keyOf={item => item.href}
      top={<View style={{ padding: spacing.sm }}><Field label="Arbeitsbereich durchsuchen" autoFocus autoCorrect={false}
        value={query} onChangeText={setQuery} placeholder="Name, Thema oder MIT-Nummer" clearButtonMode="while-editing" /></View>}
      renderItem={({ item }) => <Row {...item} />}
      empty={term.trim() ? <Empty icon="search" text="Keine Treffer." /> : <T muted>Finde Aufgaben, Projekte, Personen, Beiträge und Nachrichten.</T>} />
  )
}
