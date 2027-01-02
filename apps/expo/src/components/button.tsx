import type { ReactElement, ReactNode } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'
import type { PressableProps } from 'react-native'

import { geist, useMorning } from '@/theme/morning'
import { colors, desktopLayout, isWeb, radius, spacing, useDensity } from '@/theme/tokens'

import { Icon } from './icon'
import type { IconName } from './icon-names'
import { T } from './text'

type Props = Omit<PressableProps, 'children' | 'style'> & {
  label: string
  variant?: 'primary' | 'secondary' | 'plain'
  icon?: IconName | ReactElement
  iconOnly?: boolean
  busy?: boolean
}

const gradient = 'linear-gradient(125deg, #A82F1B, #C54B27)'
const primaryData = isWeb ? { dataSet: { primary: '' } } : {}

// A linked row can show the same action without nesting a button in a link.
export function PrimaryLabel({ label, children, idle }: { label?: string; children?: ReactNode; idle?: boolean }) {
  const { compact, phone, target } = useMorning()
  const size = label === undefined
    ? { width: target, height: target }
    : { minHeight: phone && !compact ? 36 : desktopLayout.target, paddingHorizontal: spacing.md }
  return (
    <View {...primaryData} style={[styles.primary, size, idle ? styles.idle : styles.gradient]}>
      {children}
      {label !== undefined && <T variant="label" color={colors.onAccent} style={styles.label}>{label}</T>}
    </View>
  )
}

export function Button({ label, variant = 'primary', icon, iconOnly, busy, disabled, ...props }: Props) {
  const { compact, touchTarget } = useDensity()
  const primary = variant === 'primary'
  const inactive = !!(disabled || busy)
  const idle = compact && iconOnly && inactive
  const color = primary ? (idle ? colors.textMuted : colors.onAccent)
    : variant === 'plain' ? (compact ? colors.textMuted : colors.accent) : colors.text
  const symbol = busy ? <ActivityIndicator size="small" color={color} />
    : typeof icon === 'string' ? <Icon name={icon} size={primary ? 15 : compact ? 16 : 18} color={color} /> : icon
  return (
    <Pressable
      testID={label} accessibilityRole="button" accessibilityLabel={iconOnly ? label : undefined}
      accessibilityState={{ disabled: inactive, busy: !!busy }} disabled={inactive} {...props}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        { minHeight: touchTarget },
        primary ? styles.hit : [styles.base, compact && styles.compact, styles[variant], hovered && styles.hovered],
        pressed && styles.pressed, inactive && !idle && styles.disabled
      ]}
    >
      {primary ? <PrimaryLabel label={iconOnly ? undefined : label} idle={idle}>{symbol}</PrimaryLabel> : <>
        {symbol}
        <T variant="label" color={color} style={styles.label}>{label}</T>
      </>}
    </Pressable>
  )
}

/** Secondary actions keep their width and start at the left edge. */
export function Actions({ children }: { children: ReactNode }) {
  return <View style={styles.actions}>{children}</View>
}

type IconButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  label: string; icon: IconName; size?: number; color?: string; selected?: boolean
}
export function IconButton({ label, icon, size, color, selected, disabled, ...props }: IconButtonProps) {
  const { compact, iconButton } = useDensity()
  return (
    <Pressable
      testID={label} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected, disabled: !!disabled }}
      aria-pressed={selected} disabled={disabled} hitSlop={isWeb ? 0 : 6} {...props}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.iconButton, iconButton, (hovered || selected) && styles.hovered, pressed && styles.pressed, disabled && styles.disabled
      ]}
    >
      <Icon name={icon} size={size ?? (compact ? 18 : 22)} color={color ?? (selected ? colors.accent : colors.textMuted)} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  base: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.lg, borderRadius: radius.full, borderWidth: 1, borderColor: 'transparent'
  },
  compact: { paddingHorizontal: 14 },
  hit: { justifyContent: 'center' },
  primary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: radius.full },
  gradient: { backgroundColor: colors.accent,
    ...(isWeb ? { backgroundImage: gradient } : { experimental_backgroundImage: gradient }) },
  idle: { backgroundColor: colors.muted },
  // Every variant shares one size and weight. White on red looks thinner than dark text at the same weight.
  label: { ...geist(615), flexShrink: 1, textAlign: 'center' },
  secondary: { backgroundColor: colors.card, borderColor: colors.line },
  plain: { backgroundColor: 'transparent', paddingHorizontal: spacing.sm },
  hovered: { backgroundColor: colors.muted },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.45 },
  iconButton: { borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' }
})
