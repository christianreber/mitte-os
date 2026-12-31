import { Link } from 'expo-router'
import type { Href } from 'expo-router'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'

import { colors, isWeb, radius, spacing } from '@/theme/tokens'

import { tapFeedback } from './haptics'
import { Icon } from './icon'
import type { IconName } from './icon-names'
import { T } from './text'

type RowProps = {
  title: string; subtitle?: string; leading?: ReactNode; trailing?: ReactNode; href?: Href; onPress?: () => void
  strong?: boolean; selected?: boolean; lines?: number; compact?: boolean
  /** Marks next to the title or in front of the subtitle, for example for bots. */
  titleMark?: ReactNode; subtitleMark?: ReactNode
}
export function Row({ title, subtitle, leading, trailing, href, onPress, strong, selected, lines = 2, compact, titleMark, subtitleMark }: RowProps) {
  // A link passes only plain styles on to its child, so the states cannot come from a style function.
  const [hovered, setHovered] = useState(false)
  const [pressed, setPressed] = useState(false)
  const content = (
    <Pressable
      onPress={onPress} accessibilityRole={href ? 'link' : 'button'} aria-current={selected ? 'page' : undefined}
      onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
      onPressIn={() => setPressed(true)} onPressOut={() => setPressed(false)}
      style={StyleSheet.flatten([styles.row, compact && styles.compact, hovered && styles.hovered, (pressed || selected) && styles.selected])}
    >
      {leading}
      <View style={styles.texts}>
        <View style={styles.marked}>
          <T variant="label" numberOfLines={lines} style={[styles.shrink, strong && styles.strong]}>{title}</T>
          {titleMark}
        </View>
        {!!subtitle && <View style={styles.marked}>{subtitleMark}<T variant="small" muted numberOfLines={1} style={styles.shrink}>{subtitle}</T></View>}
      </View>
      {trailing}
    </Pressable>
  )
  return href ? <Link href={href} asChild>{content}</Link> : content
}

export function Section({ title, action, children }: { title: string; action?: { label: string; href: Href }; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <T variant="heading" role="heading" aria-level={2}>{title}</T>
        {action && <Link href={action.href}><T variant="small" color={colors.accent}>{action.label}</T></Link>}
      </View>
      <View style={styles.card}>{children}</View>
    </View>
  )
}

export function Empty({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={styles.empty}>
      <Icon name={icon} size={28} color={colors.textMuted} />
      <T muted style={styles.centered}>{text}</T>
    </View>
  )
}

export function Badge({ count }: { count: number }) {
  if (!count) return null
  return <View style={styles.badge}><T variant="small" color="#ffffff" style={styles.badgeText}>{count > 99 ? '99+' : count}</T></View>
}

type ChipsProps<Value extends string> = { label: string; options: { value: Value; label: string }[]; value: Value; onChange: (value: Value) => void }
export function Chips<Value extends string>({ label, options, value, onChange }: ChipsProps<Value>) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} role="tablist" aria-label={label}>
      {options.map(option => {
        const active = option.value === value
        return (
          <Pressable
            key={option.value} role="tab" aria-selected={active} onPress={() => { tapFeedback(); onChange(option.value) }}
            style={[styles.chip, active && styles.chipActive]}
          >
            <T variant="small" color={active ? colors.text : colors.textMuted} style={active && styles.chipText}>{option.label}</T>
          </Pressable>
        )
      })}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: isWeb ? spacing.md : spacing.lg, paddingVertical: isWeb ? spacing.sm : spacing.md, minHeight: isWeb ? 48 : 60, borderRadius: isWeb ? radius.sm : 0 },
  compact: { minHeight: 36, paddingVertical: 6 },
  hovered: { backgroundColor: colors.muted },
  selected: { backgroundColor: colors.field },
  texts: { flex: 1, minWidth: 0, gap: 1 },
  strong: { fontWeight: '700' },
  marked: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  shrink: { flexShrink: 1, minWidth: 0 },
  section: { gap: spacing.sm },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: spacing.xs },
  card: { backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, overflow: 'hidden' },
  empty: { alignItems: 'center', gap: spacing.md, paddingVertical: isWeb ? 32 : 40, paddingHorizontal: spacing.xl },
  centered: { textAlign: 'center' },
  badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: colors.badge, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  chips: { gap: 2, paddingHorizontal: isWeb ? spacing.sm : spacing.lg, paddingVertical: spacing.sm },
  chip: { paddingHorizontal: spacing.md, minHeight: isWeb ? 28 : 36, justifyContent: 'center', borderRadius: radius.full },
  chipActive: { backgroundColor: colors.field },
  chipText: { fontWeight: '600' }
})
