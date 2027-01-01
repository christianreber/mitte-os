import { useWindowDimensions } from 'react-native'

import { sidebarWidthThreshold, useDensity } from './tokens'

export { geist, georgia, morning } from './tokens'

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
