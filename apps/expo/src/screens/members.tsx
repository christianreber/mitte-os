import type { Href } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Avatar } from '@/components/avatar'
import { BotBadge } from '@/components/bot-badge'
import { Field } from '@/components/form'
import { Karma } from '@/components/karma'
import { Empty, Row } from '@/components/list'
import { ListPage } from '@/components/page'
import { useWorkspace } from '@/data/workspace'
import { karmaByName } from '@/domain/karma'
import { spacing } from '@/theme/tokens'

export function MembersScreen() {
  const { data } = useWorkspace()
  const [search, setSearch] = useState('')
  const karma = karmaByName(data.fragen, data.konten)
  const query = search.trim().toLocaleLowerCase('de')
  const members = data.konten.filter(member => member.status === 'aktiv' && `${member.name} ${member.ort ?? ''}`.toLocaleLowerCase('de').includes(query))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
  return (
    <ListPage
      title="Mitglieder" data={members} keyOf={member => String(member.konto)} empty={<Empty icon="members" text="Niemand gefunden." />}
      top={<View style={styles.search}><Field label="Mitglieder suchen" value={search} onChangeText={setSearch} autoCorrect={false} /></View>}
      renderItem={({ item }) => (
        <Row
          title={item.name} subtitle={item.bot ? 'Automatisches Konto' : item.ort} titleMark={!!item.bot && <BotBadge />}
          leading={<Avatar name={item.name} />} trailing={!item.bot && <Karma named points={karma.get(item.name) ?? 0} />} href={`/members/${item.konto}` as Href}
        />
      )}
    />
  )
}
const styles = StyleSheet.create({ search: { padding: spacing.md } })
