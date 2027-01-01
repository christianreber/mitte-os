import { CSPProvider } from '@base-ui/react/csp-provider'
import { useLayoutEffect, useSyncExternalStore, type ReactNode } from 'react'

import { Density, desktop, palette, sidebarWidthThreshold, touch } from '@/theme/tokens'

// One subscription for the entire workspace. A large touch screen still needs large targets.
const touchScreen = typeof window !== 'undefined'
  ? window.matchMedia(`(width < ${sidebarWidthThreshold}px), (any-pointer: coarse), (hover: none)`)
  : null
function subscribe(changed: () => void) {
  touchScreen?.addEventListener('change', changed)
  return () => touchScreen?.removeEventListener('change', changed)
}
const current = () => touchScreen?.matches === false ? desktop : touch

/** The content security policy forbids inline style elements, including those from Base UI. */
export function Providers({ children }: { children: ReactNode }) {
  const density = useSyncExternalStore(subscribe, current, () => touch)
  useLayoutEffect(() => {
    const { style } = document.documentElement
    for (const [key, value] of Object.entries(palette)) style.setProperty('--mitte-' + key, value)
  }, [])
  useLayoutEffect(() => {
    const { style } = document.documentElement
    style.setProperty('--mitte-target', density.touchTarget + 'px')
    style.setProperty('--mitte-fieldHeight', density.field.minHeight + 'px')
    style.setProperty('--mitte-bodySize', density.type.body.fontSize + 'px')
    style.setProperty('--mitte-bodyLine', density.type.body.lineHeight + 'px')
    style.setProperty('--mitte-smallSize', density.type.small.fontSize + 'px')
  }, [density])
  return (
    <CSPProvider disableStyleElements>
      <Density.Provider value={density}>{children}</Density.Provider>
    </CSPProvider>
  )
}
