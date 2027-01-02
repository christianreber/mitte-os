import { router } from 'expo-router'
import { useMemo, useState } from 'react'
import { StyleSheet, TextInput, View } from 'react-native'

import { Button } from '@/components/button'
import { Choice } from '@/components/choice'
import { Empty } from '@/components/list'
import { columns, MemberColumns, MemberRow, useKarma, type Sort } from '@/components/member-directory'
import { MorningIcon } from '@/components/morning-icon'
import { ListPage } from '@/components/page'
import { openServicePage } from '@/components/private-page'
import { T } from '@/components/text'
import { noteActivity } from '@/data/polling'
import { useWorkspace } from '@/data/workspace'
import { applicationRestriction } from '@/domain/applications'
import { geist, morning, useMorning } from '@/theme/morning'
import { desktop, radius, spacing } from '@/theme/tokens'

const collation = new Intl.Collator('de', { sensitivity: 'base' })
const ordering = columns.flatMap(({ label, value }) => [
  { label: label + (value === 'karma' ? ' ↑' : ' (A–Z)'), value },
  { label: label + (value === 'karma' ? ' ↓' : ' (Z–A)'), value: '-' + value }
])

export function MembersScreen() {
  const { data, profile } = useWorkspace()
  const { phone, type, target, compact } = useMorning()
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
  const sort = (key: Sort) => setOrder((by === key ? !reverse : key === 'karma') ? '-' + key : key)
  return (
    <ListPage
      title="Mitglieder" data={members} keyOf={member => String(member.konto)} empty={<Empty icon="members" text="Niemand gefunden." />}
      actions={[{ label: 'Einladen', icon: 'add', onPress: () => router.push('/members/invite') }]}
      top={(
        <View style={styles.top}>
          <View style={styles.actions}>
            <View style={[styles.search, phone && styles.full, compact ? desktop.field : { minHeight: target }]}>
              <MorningIcon name="search" size={15} color={morning.muted} />
              <TextInput testID="Mitglieder suchen" aria-label="Mitglieder suchen" placeholder="Name oder Ort suchen"
                autoCorrect={false} value={search} onChange={noteActivity} onChangeText={setSearch}
                placeholderTextColor={morning.muted} style={[styles.input, compact && styles.compact, { fontSize: type.body }]} />
            </View>
            {!applicationRestriction(profile) && <Button variant="secondary" label="Bewerbungen" onPress={() => router.push('/applications')} />}
            {profile.verwaltung && !profile.testbetrieb && !profile.terminTestpost &&
              <Button variant="plain" label="Mitglieder verwalten" icon="link" onPress={() => openServicePage('/verwaltung')} />}
          </View>
          {phone ? <View style={styles.actions}>
            <Choice label="Sortieren" value={order} options={ordering} onChange={setOrder} />
            <T variant="small" muted>{members.length === 1 ? '1 Mitglied' : members.length + ' Mitglieder'}</T>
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
  search: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, backgroundColor: morning.card,
    borderRadius: radius.full, borderWidth: 1, borderColor: morning.line, gap: spacing.sm, width: 280, maxWidth: '100%' },
  full: { width: '100%' },
  compact: { paddingVertical: spacing.xs },
  input: { ...geist(), color: morning.text, flex: 1, minWidth: 0, paddingVertical: spacing.sm }
})
