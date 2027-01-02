import { SymbolView } from 'expo-symbols'

import { colors } from '@/theme/tokens'

import { icons } from './icon-names'
import type { IconProps } from './icon-names'

export function Icon({ name, size = 22, color = colors.text }: IconProps) {
  const { ios, android } = icons[name]
  return <SymbolView name={{ ios, android }} size={size} tintColor={color} style={{ width: size, height: size }} />
}
