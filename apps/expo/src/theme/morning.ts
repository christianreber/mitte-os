import { createContext, useContext } from 'react'

import { desktopLayout, sidebarWidthThreshold, useDensity } from './tokens'

export { geist, georgia, morning } from './tokens'

// Publish only layout transitions, never the live width of a resizing browser.
const railAt = 640
const fullAt = 960
const wideAt = 1200
const touchDesktopAt = 1100
export const pointerSteps = [wideAt, fullAt, sidebarWidthThreshold, railAt]
export const touchSteps = [touchDesktopAt, sidebarWidthThreshold]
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
  const split = width >= sidebarWidthThreshold
  const size = compact
    ? width < railAt ? 'phone' : width < fullAt ? 'duo' : 'desktop'
    : !split ? 'phone' : width < touchDesktopAt ? 'duo' : 'desktop'
  return {
    size, phone: size === 'phone', duo: size === 'duo', desktop: size === 'desktop',
    sidebar: compact ? desktopLayout.sidebar : touchLayouts[size].sidebar,
    header: compact ? desktopLayout.header : touchLayouts[size].header,
    type: compact ? desktopLayout.type : touchLayouts[size].type,
    contentWidth: compact ? desktopLayout.contentWidth : 812,
    inset: compact ? (width >= wideAt ? 48 : width >= railAt ? 20 : 16) : size === 'phone' ? 20 : 36,
    compact, target: touchTarget, split
  } as const
}
