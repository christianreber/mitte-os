import { createContext, useContext } from 'react'
import { Platform, type TextStyle } from 'react-native'

export const isWeb = Platform.OS === 'web'

export const morning = {
  background: isWeb ? '#F9F7F0' : '#FCFBF8',
  sidebar: isWeb ? '#F3F0E9' : '#F3F0EA',
  selected: isWeb ? '#E6E3DB' : '#F1DFD1',
  card: '#FFFDF9',
  scrim: '#29201824',
  line: '#E6E2DB',
  text: '#262420',
  muted: isWeb ? '#6C6861' : '#716C65',
  accent: '#BC4828',
  green: '#207052',
  orange: '#C96919',
  badge: '#E7E2DA',
  white: '#FFFFFF'
} as const

/** One semantic palette for native views, the browser and its portalled menus. */
export const palette = {
  sidebar: morning.sidebar,
  background: morning.background,
  card: morning.card,
  muted: morning.sidebar,
  field: morning.badge,
  line: morning.line,
  text: morning.text,
  textMuted: morning.muted,
  accent: morning.accent,
  accentSoft: morning.selected,
  onAccent: morning.white,
  success: morning.green,
  warning: '#aa4b13',
  warningSoft: '#f3dfd2',
  badge: '#db2b26',
  overlay: '#00000059',
  shadow: '#0000002e',
  avatarBlue: '#dde5f2',
  avatarLilac: '#ebe0f2',
  avatarGold: '#f2e8cd',
  avatarTeal: '#d8eaec'
}

// Static StyleSheets can resolve new values without rebuilding a screen on the web.
// Fallbacks also cover the first paint and pages rendered outside Providers.
export const colors = isWeb
  ? Object.fromEntries(Object.entries(palette).map(([key, color]) => [key, `var(--mitte-${key}, ${color})`])) as typeof palette
  : palette

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 }
export const radius = { sm: 8, md: 10, lg: 14, xl: 18, full: 999 }
export const desktopLayout = {
  sidebar: 224, rail: 60, contentWidth: 780, header: 44, target: 32,
  avatar: 26, navIcon: 16, taskHeight: 40, discussionHeight: 52,
  sectionWeight: 525,
  type: { title: 28, titleLine: 34, section: 16, nav: 13, body: 14, meta: 12.5, action: 12.5 }
} as const

// Contextual columns (messages, documents, settings) need more room than the icon rail.
export const sidebarWidthThreshold = 820

// Variable font weights are available on web. Native Text accepts hundred steps.
export const listTitleWeight = (isWeb ? 460 : 500) as TextStyle['fontWeight']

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

function metrics(compact: boolean) {
  const touchTarget = compact ? desktopLayout.target : 44
  const { type, sectionWeight } = desktopLayout
  return {
    compact, touchTarget,
    iconButton: { width: touchTarget, height: touchTarget },
    field: { minHeight: compact ? 34 : 48 },
    compactRow: { minHeight: Math.max(touchTarget, 36), paddingVertical: compact ? 6 : spacing.sm },
    row: { minHeight: compact ? 48 : 60, paddingHorizontal: compact ? spacing.md : spacing.lg, paddingVertical: compact ? spacing.sm : spacing.md },
    type: {
      title: { fontSize: compact ? type.title : 30, lineHeight: compact ? type.titleLine : 36, ...georgia() },
      heading: { fontSize: compact ? type.section : 17, lineHeight: compact ? 22 : 24, ...geist(compact ? sectionWeight : 615) },
      label: { fontSize: compact ? type.body : 16, lineHeight: compact ? 20 : 22, ...geist(525) },
      body: { fontSize: compact ? type.body : 16, lineHeight: compact ? 21 : 23, ...geist() },
      small: { fontSize: compact ? type.meta : 13, lineHeight: compact ? 18 : 19, ...geist() }
    }
  } as const
}

export const touch = metrics(false)
export const desktop = metrics(true)
export const Density = createContext(touch)
export const useDensity = () => useContext(Density)
