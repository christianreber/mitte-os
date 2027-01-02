import { Link, router } from 'expo-router'
import type { Href } from 'expo-router'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { type KeyDownEvent, Pressable, ScrollView, StyleSheet, View } from 'react-native'

import { colors, geist, isWeb, morning, spacing, useDensity } from '@/theme/tokens'

import { Button } from './button'
import { tapFeedback } from './haptics'
import { Icon } from './icon'
import type { IconName } from './icon-names'
import { T } from './text'

type RowProps = {
  title: string; subtitle?: string; leading?: ReactNode; trailing?: ReactNode; href?: Href; onPress?: () => void
  strong?: boolean; selected?: boolean; lines?: number; compact?: boolean
}
export function Row({ title, subtitle, leading, trailing, href, onPress, strong, selected, lines, compact }: RowProps) {
  // A link passes only plain styles on to its child, so the states cannot come from a style function.
  const density = useDensity()
  const [hovered, setHovered] = useState(false)
  const [pressed, setPressed] = useState(false)
  const content = (
    <Pressable
      onPress={onPress} accessibilityRole={href ? 'link' : 'button'} aria-current={selected ? 'page' : undefined}
      onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}
      onPressIn={() => setPressed(true)} onPressOut={() => setPressed(false)}
      style={StyleSheet.flatten([styles.row, density.row, compact && density.compactRow, hovered && styles.hovered, (pressed || selected) && styles.selected])}
    >
      {leading}
      <View style={styles.texts}>
        <T variant="label" numberOfLines={lines ?? (density.compact ? undefined : 2)} style={strong ? styles.strong : styles.title}>{title}</T>
        {!!subtitle && <T variant="small" muted numberOfLines={1}>{subtitle}</T>}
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
        {action && <Button variant="plain" icon="add" label={action.label} onPress={() => router.push(action.href)} />}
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
  return <View style={styles.badge}><T variant="small" color={colors.onAccent} style={styles.badgeText}>{count > 99 ? '99+' : count}</T></View>
}

// Browser Back should revisit the previous filter. Keep native stacks shallow.
export const changeFilter = (path: Href) => isWeb ? router.push(path) : router.replace(path)

// Moving focus must not push a route or change a form. Activate with Enter (Pressable) or Space.
function moveTab(event: KeyDownEvent) {
  const { altKey, metaKey, ctrlKey, key } = event.nativeEvent
  const tab: unknown = event.currentTarget
  if (!(tab instanceof HTMLElement) || altKey || metaKey || ctrlKey) return
  const list = tab.closest('[role=tablist]')
  if (!list) return
  const tabs = Array.from(list.querySelectorAll<HTMLElement>('[role=tab]:not([aria-disabled=true])'))
  const index = tabs.indexOf(tab)
  if (index < 0) return
  let next: number
  switch (key) {
    case ' ': event.preventDefault(); tab.click(); return
    case 'Home': next = 0; break
    case 'End': next = tabs.length - 1; break
    case 'ArrowLeft': next = (index + tabs.length - 1) % tabs.length; break
    case 'ArrowRight': next = (index + 1) % tabs.length; break
    default: return
  }
  event.preventDefault()
  tabs[next]!.focus()
}

export const tabProps = (active: boolean, disabled = false) => ({
  role: 'tab', 'aria-selected': active,
  ...(isWeb && { tabIndex: active && !disabled ? 0 : -1, onKeyDown: moveTab } as const)
} as const)

type ChipsProps<Value extends string> = { label: string; options: { value: Value; label: string }[]; value: Value; onChange: (value: Value) => void }
export function Chips<Value extends string>({ label, options, value, onChange }: ChipsProps<Value>) {
  const { compact, touchTarget } = useDensity()
  const tabs = options.map(option => {
    const active = option.value === value
    return (
      <Pressable
        key={option.value} {...tabProps(active)} onPress={() => { if (!active) { tapFeedback(); onChange(option.value) } }}
        style={[styles.chip, { minHeight: touchTarget }, active && (compact ? styles.current : styles.chipActive)]}
      >
        <T variant="small" color={active ? colors.text : colors.textMuted} style={active && (compact ? styles.currentText : styles.chipText)}>{option.label}</T>
      </Pressable>
    )
  })
  if (compact) return <View style={[styles.chips, styles.wrapping]} role="tablist" aria-label={label}>{tabs}</View>
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} role="tablist" aria-label={label}>
      {tabs}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderBottomColor: colors.line, borderBottomWidth: StyleSheet.hairlineWidth },
  hovered: { backgroundColor: colors.muted },
  selected: { backgroundColor: morning.selected },
  texts: { flex: 1, minWidth: 0, gap: 1 },
  title: geist('list'),
  strong: geist(615),
  section: { gap: spacing.sm },
  sectionHead: { flexWrap: 'wrap', gap: spacing.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  card: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  empty: { alignItems: 'center', gap: spacing.md, paddingVertical: isWeb ? 32 : 40, paddingHorizontal: spacing.xl },
  centered: { textAlign: 'center' },
  badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: colors.badge, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  chips: { gap: spacing.lg, paddingHorizontal: isWeb ? 0 : spacing.lg, paddingBottom: spacing.sm },
  wrapping: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.xs },
  chip: { justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  current: { borderBottomColor: colors.text },
  currentText: geist(525),
  chipActive: { borderBottomColor: colors.accent },
  chipText: { ...geist(525), color: colors.accent }
})
