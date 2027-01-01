import { Text } from 'react-native'
import type { TextProps } from 'react-native'

import { colors, type touch, useDensity } from '@/theme/tokens'

type Props = TextProps & { variant?: keyof typeof touch.type; muted?: boolean; color?: string }

export function T({ variant = 'body', muted, color, style, ...props }: Props) {
  const { type } = useDensity()
  return <Text {...props} style={[type[variant], { color: color ?? (muted ? colors.textMuted : colors.text) }, style]} />
}
