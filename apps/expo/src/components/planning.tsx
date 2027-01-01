import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { geist, morning } from '@/theme/morning'
import { colors, spacing } from '@/theme/tokens'

import { T } from './text'

export function PhaseBadge({ label, active }: { label: string; active: boolean }) {
  return (
    <View style={[styles.badge, active && styles.active]}>
      <T variant="small" style={styles.text} color={active ? morning.green : morning.muted}>{label}</T>
    </View>
  )
}

export function PlanningToolbar({ children }: { children: ReactNode }) {
  return <View style={styles.toolbar}>{children}</View>
}

export function PlanningActions({ children }: { children: ReactNode }) {
  return <View style={[styles.toolbar, styles.actions]}>{children}</View>
}

const styles = StyleSheet.create({
  badge: { alignSelf: 'center', backgroundColor: morning.sidebar, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 2 },
  active: { backgroundColor: '#E1EFE7' },
  text: { ...geist(525), fontSize: 12, lineHeight: 17 },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  actions: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, justifyContent: 'space-between', paddingTop: spacing.lg }
})
