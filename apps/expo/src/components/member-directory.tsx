import { Link, type Href } from 'expo-router'
import { useMemo } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { useSelection } from '@/data/workspace'
import { directSlug } from '@/domain/conversations'
import { scoreText } from '@/domain/discussions'
import type { Member } from '@/domain/types'
import { geist, morning, useMorning } from '@/theme/morning'
import { desktopLayout, isWeb, spacing } from '@/theme/tokens'

import { Avatar } from './avatar'
import { CallButton } from './call-button'
import { Icon } from './icon'
import { MorningIcon } from './morning-icon'
import { T } from './text'

/** Same rule as the web member list. Legacy points count, self-votes never do. */
export function useKarma() {
  const discussions = useSelection(state => state.data.fragen)
  return useMemo(() => {
    const totals = new Map<string, number>()
    for (const discussion of discussions ?? []) {
      for (const item of [discussion, ...discussion.beitraege]) {
        const others = (names?: string[]) => names?.filter(name => name !== item.person).length ?? 0
        totals.set(item.person, (totals.get(item.person) ?? 0) + (item.anzahl ?? 0) + others(item.zustimmung) - others(item.ablehnung))
      }
    }
    return totals
  }, [discussions])
}

export type Sort = 'name' | 'place' | 'karma'
export const columns = [
  { label: 'Name', value: 'name' }, { label: 'Ort', value: 'place' }, { label: 'Karma', value: 'karma' }
] satisfies { label: string; value: Sort }[]

export function MemberColumns({ by, reverse, sort }: { by: Sort; reverse: boolean; sort: (key: Sort) => void }) {
  const { desktop, target } = useMorning()
  function column(key: Sort) {
    const current = by === key
    const label = columns.find(entry => entry.value === key)!.label
    return (
      <Pressable key={key} accessibilityRole="button" onPress={() => sort(key)} accessibilityLabel={'Nach ' + label + ' sortieren'}
        style={[styles.inline, styles[key], { minHeight: target }]}>
        <T variant="small" muted={!current} style={current && styles.active}>{label}</T>
        {current && <MorningIcon name={reverse ? 'arrowDown' : 'arrowUp'} size={13} />}
      </Pressable>
    )
  }
  return (
    <View style={styles.row}>
      <View style={styles.main}>
        {column('name')}
        {column('place')}
        {desktop && <T variant="small" muted style={styles.team}>Team</T>}
        {column('karma')}
      </View>
      <View style={{ width: target * 2 }} />
    </View>
  )
}

export function MemberRow({ member, own, teams, points }: { member: Member; own: boolean; teams: string; points: number }) {
  const { compact, phone, desktop, target } = useMorning()
  const metadata = compact ? 'small' : 'body'
  // Matches the task list. Phones need room for the place below the name.
  const minHeight = phone ? (compact ? 48 : 62) : compact ? desktopLayout.taskHeight : 48
  const url = `/members/${member.konto}` as Href
  const destination = own ? '/account/profile' : '/messages/' + encodeURIComponent(directSlug(member.name))
  const action = StyleSheet.flatten([styles.button, { width: target, height: target }])
  return (
    <View style={[styles.row, { minHeight }]}>
      <Link href={url} asChild>
        <Pressable style={StyleSheet.flatten([styles.main, styles.fill])} accessibilityRole="link">
          <View style={[styles.inline, styles.name]}>
            <Avatar morning name={member.name} size={compact ? desktopLayout.avatar : phone ? 38 : 34} />
            <View style={styles.details}>
              <T numberOfLines={phone ? 2 : 1} style={compact ? geist('list') : styles.title}>
                {member.name}{own && <T muted variant="small"> (du)</T>}
              </T>
              {phone && !!member.ort && <T numberOfLines={1} variant="small" muted>{member.ort}</T>}
            </View>
          </View>
          {!phone && <>
            <T numberOfLines={1} variant={metadata} muted style={styles.place}>{member.ort || '–'}</T>
            {desktop && <T numberOfLines={1} variant={metadata} muted style={styles.team}>{teams || '–'}</T>}
            <View style={[styles.inline, styles.karma]}>
              <MorningIcon name="arrowUp" size={14} color={morning.muted} />
              <T variant={metadata} muted style={styles.number}>{scoreText(points)}</T>
            </View>
          </>}
        </Pressable>
      </Link>
      <Link href={destination as Href} asChild>
        <Pressable style={action} accessibilityRole="link" accessibilityLabel={own ? 'Mein Profil bearbeiten' : 'Nachricht an ' + member.name}>
          {own ? <Icon name="edit" size={16} color={morning.muted} /> : <MorningIcon name="messages" size={16} color={morning.muted} />}
        </Pressable>
      </Link>
      {isWeb && !own
        ? <CallButton name={member.name} recipient={member.konto} />
        : <View style={action} pointerEvents="none"><MorningIcon name="next" size={13} color={morning.muted} /></View>}
    </View>
  )
}
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: morning.line },
  main: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  fill: { alignSelf: 'stretch', paddingVertical: spacing.xs },
  inline: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { flex: 1.4, minWidth: 0 },
  place: { flex: 1, minWidth: 0 },
  team: { flex: 1.1, minWidth: 0 },
  karma: { width: 80 },
  title: { ...geist(525), color: morning.text },
  number: { fontVariant: ['tabular-nums'], flexShrink: 1 },
  details: { flex: 1, minWidth: 0 },
  active: { ...geist(615), color: morning.text },
  button: { alignItems: 'center', justifyContent: 'center' }
})
