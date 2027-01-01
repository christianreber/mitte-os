import { Platform, useWindowDimensions, type TextStyle } from 'react-native'

import { isWeb, sidebarWidthThreshold } from './tokens'

/** Morgenlicht 06. Only apply these roles to reviewed surfaces as they migrate. */
export const morning = {
  background: '#FCFBF8',
  sidebar: '#F3F0EA',
  selected: '#F1DFD1',
  card: '#FFFDF9',
  line: '#E6E2DB',
  text: '#262420',
  muted: '#716C65',
  accent: '#BC4828',
  green: '#207052',
  orange: '#C96919',
  badge: '#E7E2DA',
  white: '#FFFFFF'
} as const

// Width, not the device or input method, controls the layout during folding.
export function useMorning() {
  const { width } = useWindowDimensions()
  const size = width < sidebarWidthThreshold ? 'phone' : width < 1100 ? 'duo' : 'desktop'
  return {
    size, phone: size === 'phone', duo: size === 'duo', desktop: size === 'desktop',
    sidebar: size === 'phone' ? 0 : size === 'duo' ? 250 : 255
  } as const
}

// The web face is variable. Each native file has the corresponding weight baked in.
export function geist(weight: 430 | 525 | 615 = 430): TextStyle {
  return isWeb
    ? { fontFamily: 'Geist, system-ui, sans-serif', fontWeight: weight as TextStyle['fontWeight'] }
    : { fontFamily: 'MitteGeist' + weight, fontWeight: 'normal' }
}

export function georgia(italic = false): TextStyle {
  return {
    fontFamily: isWeb ? 'Georgia, "Times New Roman", serif' : Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: italic ? 'italic' : 'normal', fontWeight: 'normal'
  }
}
