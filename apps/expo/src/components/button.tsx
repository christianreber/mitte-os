import { ActivityIndicator, Pressable, StyleSheet } from 'react-native'
import type { PressableProps } from 'react-native'

import { colors, isWeb, radius, spacing, useDensity } from '@/theme/tokens'

import { Icon } from './icon'
import type { IconName } from './icon-names'
import { T } from './text'

type Props = Omit<PressableProps, 'children' | 'style'> & {
  label: string
  variant?: 'primary' | 'secondary' | 'plain'
  icon?: IconName
  busy?: boolean
}

export function Button({ label, variant = 'primary', icon, busy, disabled, ...props }: Props) {
  const { compact, touchTarget } = useDensity()
  const color = variant === 'primary' ? colors.onAccent : variant === 'plain' ? (compact ? colors.textMuted : colors.accent) : colors.text
  const inactive = disabled || busy
  return (
    <Pressable
      testID={label} accessibilityRole="button" accessibilityState={{ disabled: !!inactive, busy: !!busy }} disabled={inactive} {...props}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.base, { minHeight: touchTarget }, compact && styles.compact, styles[variant], hovered && variant !== 'primary' && styles.hovered,
        (pressed || (hovered && variant === 'primary')) && styles.pressed, inactive && styles.disabled
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={color} /> : icon && <Icon name={icon} size={compact ? 16 : 18} color={color} />}
      <T variant="label" color={color} style={{ flexShrink: 1, textAlign: 'center' }}>{label}</T>
    </Pressable>
  )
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
  base: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.lg, borderRadius: radius.full, borderWidth: 1, borderColor: 'transparent'
  },
  compact: { paddingHorizontal: 14 },
  primary: { backgroundColor: colors.accent },
  secondary: { backgroundColor: colors.card, borderColor: colors.line },
  plain: { backgroundColor: 'transparent', paddingHorizontal: spacing.sm },
  hovered: { backgroundColor: colors.muted },
  pressed: { opacity: 0.75 },
  disabled: { opacity: 0.45 },
  iconButton: { borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' }
})
