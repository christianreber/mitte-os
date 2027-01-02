import { router } from 'expo-router'
import { useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Button } from '@/components/button'
import { FilterChoice } from '@/components/filter-choice'
import { Empty } from '@/components/list'
import { columns, MemberColumns, MemberRow, useKarma, type Sort } from '@/components/member-directory'
import { ListPage } from '@/components/page'
import { openServicePage } from '@/components/private-page'
import { SearchField } from '@/components/search-field'
import { T } from '@/components/text'
import { useWorkspace } from '@/data/workspace'
import { applicationRestriction } from '@/domain/applications'
import { useMorning } from '@/theme/morning'
import { spacing } from '@/theme/tokens'

const collation = new Intl.Collator('de', { sensitivity: 'base' })
const ordering = columns.flatMap(({ label, value }) => [
  { label: label + (value === 'karma' ? ' ↑' : ' (A–Z)'), value },
  { label: label + (value === 'karma' ? ' ↓' : ' (Z–A)'), value: '-' + value }
])

export function MembersScreen() {
  const { data, profile } = useWorkspace()
  const { phone } = useMorning()
  const [search, setSearch] = useState('')
  const [order, setOrder] = useState('name')
  const reverse = order.startsWith('-')
  const by = (reverse ? order.slice(1) : order) as Sort
  const karma = useKarma()
  const teams = useMemo(() => {
    const map = new Map<string, string>()
    for (const team of data.teams) for (const member of team.mitglieder) {
      map.set(member, map.has(member) ? map.get(member) + ', ' + team.name : team.name)
    }
    return map
  }, [data.teams])
  const members = useMemo(() => {
    const terms = search.trim().toLocaleLowerCase('de').split(/\s+/)
    return data.konten.filter(member => {
      if (member.status !== 'aktiv') return false
      const text = `${member.name} ${member.ort ?? ''}`.toLocaleLowerCase('de')
      return terms.every(term => text.includes(term))
    }).sort((a, b) => {
      const name = collation.compare(a.name, b.name)
      const primary = by === 'karma' ? (karma.get(a.name) ?? 0) - (karma.get(b.name) ?? 0)
        : by === 'place' ? collation.compare(a.ort ?? '', b.ort ?? '') : name
      return (reverse ? -primary : primary) || name
    })
  }, [data.konten, search, by, reverse, karma])
  const count = <T variant="small" muted style={styles.count}>{members.length === 1 ? '1 Mitglied' : members.length + ' Mitglieder'}</T>
  const sort = (key: Sort) => setOrder((by === key ? !reverse : key === 'karma') ? '-' + key : key)
  return (
    <ListPage
      title="Mitglieder" data={members} keyOf={member => String(member.konto)} empty={<Empty icon="members" text="Niemand gefunden." />}
      actions={[{ label: 'Einladen', icon: 'add', onPress: () => router.push('/members/invite') }]}
      top={(
        <View style={styles.top}>
          <View style={styles.actions}>
            <SearchField label="Mitglieder suchen" placeholder="Name oder Ort suchen" value={search} onChange={setSearch} />
            {!applicationRestriction(profile) && <Button variant="secondary" label="Bewerbungen" onPress={() => router.push('/applications')} />}
            {profile.verwaltung && !profile.testbetrieb && !profile.terminTestpost &&
              <Button variant="plain" label="Mitglieder verwalten" icon="link" onPress={() => openServicePage('/verwaltung')} />}
            {!phone && count}
          </View>
          {phone ? <View style={styles.actions}>
            <FilterChoice label="Sortieren" value={order} options={ordering} onChange={setOrder} />
            {count}
          </View> : <MemberColumns by={by} reverse={reverse} sort={sort} />}
        </View>
      )}
      renderItem={({ item }) => <MemberRow member={item} own={item.konto === profile.id}
        teams={teams.get(item.name) ?? ''} points={karma.get(item.name) ?? 0} />}
    />
  )
}
const styles = StyleSheet.create({
  top: { gap: spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  count: { marginLeft: 'auto' }
})
