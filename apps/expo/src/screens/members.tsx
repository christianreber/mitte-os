import { router, type Href } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Avatar } from '@/components/avatar'
import { Button } from '@/components/button'
import { Field } from '@/components/form'
import { Empty, Row } from '@/components/list'
import { ListPage } from '@/components/page'
import { useWorkspace } from '@/data/workspace'
import { applicationRestriction } from '@/domain/applications'
import { spacing } from '@/theme/tokens'

export function MembersScreen() {
  const { data, profile } = useWorkspace()
  const [search, setSearch] = useState('')
  const query = search.trim().toLocaleLowerCase('de')
  const members = data.konten.filter(member => member.status === 'aktiv' && `${member.name} ${member.ort ?? ''}`.toLocaleLowerCase('de').includes(query))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'))
  return (
    <ListPage
      title="Mitglieder" data={members} keyOf={member => String(member.konto)} empty={<Empty icon="members" text="Niemand gefunden." />}
      actions={[{ label: 'Einladen', icon: 'add', onPress: () => router.push('/members/invite') }]}
      top={(
        <View style={styles.search}>
          {!applicationRestriction(profile) && <Button variant="secondary" label="Bewerbungen" onPress={() => router.push('/applications')} />}
          {profile.verwaltung && !profile.testbetrieb && <Button variant="plain" label="Mitglieder verwalten" onPress={() => router.push('/account/members')} />}
          <Field label="Mitglieder suchen" value={search} onChangeText={setSearch} autoCorrect={false} />
        </View>
      )}
      renderItem={({ item }) => <Row title={item.name} subtitle={item.ort} leading={<Avatar name={item.name} />} href={`/members/${item.konto}` as Href} />}
    />
  )
}
const styles = StyleSheet.create({ search: { padding: spacing.md, gap: spacing.md } })
