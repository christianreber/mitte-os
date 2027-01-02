import { createContext, useContext } from 'react'

import { paneLayout, railAt, wideAt } from './layout'
import { desktopLayout, useDensity } from './tokens'

export { geist, georgia, morning } from './tokens'

// Publish only layout transitions, never the live width of a resizing browser.
export const Layout = createContext(0)

const touchLayouts = {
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
  const width = useContext(Layout)
  const { compact, touchTarget } = useDensity()
  const { size, split, wideRows } = paneLayout(width, compact)
  return {
    size, phone: size === 'phone', duo: size === 'duo', desktop: size === 'desktop',
    sidebar: compact ? desktopLayout.sidebar : split && !wideRows ? touchLayouts.duo.sidebar : touchLayouts[size].sidebar,
    header: compact ? desktopLayout.header : touchLayouts[size].header,
    type: compact ? desktopLayout.type : touchLayouts[size].type,
    contentWidth: compact ? desktopLayout.contentWidth : 812,
    inset: compact ? (width >= wideAt ? 48 : width >= railAt ? 20 : 16) : size === 'phone' ? 20 : 36,
    compact, target: touchTarget, split, wideRows
  } as const
}
