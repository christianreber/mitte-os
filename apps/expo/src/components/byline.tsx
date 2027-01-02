import { Link } from 'expo-router'
import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { useSelection } from '@/data/workspace'
import { geist, morning } from '@/theme/morning'
import { spacing } from '@/theme/tokens'

import { Avatar } from './avatar'
import { T } from './text'

/** The author, the details of an entry and its secondary actions on one line below the title. */
export function Byline({ person, prefix, children, actions }: { person: string; prefix?: string; children?: ReactNode; actions?: ReactNode }) {
  const account = useSelection(({ data }) => data.konten.find(member => member.name === person)?.konto)
  return (
    <View style={styles.line}>
      <Avatar morning name={person} size={28} />
      <T variant="small" muted style={styles.details}>
        {prefix && prefix + ' '}
        <T variant="small" style={styles.name}>{account ? <Link href={`/members/${account}`}>{person}</Link> : person}</T>
        {children && <>{' · '}{children}</>}
      </T>
      {actions && <View style={styles.actions}>{actions}</View>}
    </View>
  )
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  details: { flex: 1, minWidth: 0 },
  name: { ...geist(525), color: morning.text },
  actions: { flexDirection: 'row', alignItems: 'center' }
})
