import { Platform, useWindowDimensions, type TextStyle } from 'react-native'

import { isWeb, listTitleWeight, sidebarWidthThreshold, useDensity } from './tokens'

/** Morgenlicht 06. Only apply these roles to reviewed surfaces as they migrate. */
export const morning = {
  background: '#FCFBF8',
  sidebar: '#F3F0EA',
  selected: '#F1DFD1',
  card: '#FFFDF9',
  scrim: '#29201824',
  line: '#E6E2DB',
  text: '#262420',
  muted: '#716C65',
  accent: '#BC4828',
  green: '#207052',
  orange: '#C96919',
  badge: '#E7E2DA',
  white: '#FFFFFF'
} as const

// Keep typography and line lengths independent of the pointer's target size.
const layouts = {
  phone: {
    sidebar: 0, header: 52,
    type: { title: 30, titleLine: 36, section: 17, nav: 16, body: 16, meta: 13, action: 13 }
  },
  duo: {
    sidebar: 250, header: 48,
    type: { title: 28, titleLine: 34, section: 16, nav: 14, body: 15, meta: 13, action: 13 }
  },
  desktop: {
    sidebar: 255, header: 44,
    type: { title: 32, titleLine: 38, section: 16, nav: 13.5, body: 14, meta: 12.5, action: 12.5 }
  }
} as const

export function useMorning() {
  const { width } = useWindowDimensions()
  const { compact, touchTarget } = useDensity()
  const size = width < sidebarWidthThreshold ? 'phone' : width < 1100 ? 'duo' : 'desktop'
  return {
    size, phone: size === 'phone', duo: size === 'duo', desktop: size === 'desktop',
    ...layouts[size], contentWidth: 812, compact, target: touchTarget
  } as const
}

// Native uses the nearest bundled face for the web workspace's list titles.
export function geist(weight: 430 | 'list' | 525 | 615 = 430): TextStyle {
  return isWeb
    ? { fontFamily: 'Geist, system-ui, sans-serif', fontWeight: weight === 'list' ? listTitleWeight : weight as TextStyle['fontWeight'] }
    : { fontFamily: 'MitteGeist' + (weight === 'list' ? 430 : weight), fontWeight: 'normal' }
}

export function georgia(italic = false): TextStyle {
  return {
    fontFamily: isWeb ? 'Georgia, "Times New Roman", serif' : Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontStyle: italic ? 'italic' : 'normal', fontWeight: 'normal'
  }
}
