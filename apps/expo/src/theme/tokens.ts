import { createContext, useContext } from 'react'
import { Platform, type TextStyle } from 'react-native'

export const isWeb = Platform.OS === 'web'

/** One semantic palette for native views, the browser and its portalled menus. */
export const palette = {
  sidebar: '#f4f1e9',
  background: '#faf7ef',
  card: '#fffefa',
  muted: '#f0ede6',
  field: '#e8e5dd',
  line: '#0000001a',
  text: '#191919',
  textMuted: '#606060',
  accent: '#216850',
  accentSoft: '#dfeae0',
  onAccent: '#ffffff',
  success: '#16754c',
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
export const contentWidth = 760
export const sidebarWidthThreshold = 820

// Variable font weights are available on web. Native Text accepts hundred steps.
export const listTitleWeight = (isWeb ? 460 : 500) as TextStyle['fontWeight']
const headingWeight = (isWeb ? 550 : 600) as TextStyle['fontWeight']

function metrics(compact: boolean) {
  const touchTarget = compact ? 32 : 44
  return {
    compact, touchTarget,
    iconButton: { width: touchTarget, height: touchTarget },
    field: { minHeight: compact ? 38 : 48 },
    compactRow: { minHeight: Math.max(touchTarget, 36), paddingVertical: compact ? 6 : spacing.sm },
    row: { minHeight: compact ? 48 : 60, paddingHorizontal: compact ? spacing.md : spacing.lg, paddingVertical: compact ? spacing.sm : spacing.md },
    type: {
      title: { fontSize: compact ? 24 : 26, lineHeight: compact ? 32 : 34, fontWeight: headingWeight },
      heading: { fontSize: compact ? 15 : 18, lineHeight: compact ? 22 : 25, fontWeight: headingWeight },
      label: { fontSize: compact ? 14 : 16, lineHeight: compact ? 20 : 22, fontWeight: '500' },
      body: { fontSize: compact ? 14 : 16, lineHeight: compact ? 22 : 23, fontWeight: '400' },
      small: { fontSize: compact ? 12.5 : 14, lineHeight: compact ? 18 : 19, fontWeight: '400' }
    }
  } as const
}

export const touch = metrics(false)
export const desktop = metrics(true)
export const Density = createContext(touch)
export const useDensity = () => useContext(Density)
