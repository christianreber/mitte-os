import { CSPProvider } from '@base-ui/react/csp-provider'
import { useLayoutEffect, useSyncExternalStore, type ReactNode } from 'react'

import { pointerSteps, touchSteps } from '@/theme/layout'
import { Layout } from '@/theme/morning'
import { Density, desktop, palette, touch } from '@/theme/tokens'

// Observe input separately so a large touch screen still has large targets.
const touchScreen = typeof window !== 'undefined'
  ? window.matchMedia('(any-pointer: coarse)')
  : null
function subscribeInput(changed: () => void) {
  touchScreen?.addEventListener('change', changed)
  return () => touchScreen?.removeEventListener('change', changed)
}
function watchLayout(steps: number[]) {
  const columns = typeof window === 'undefined' ? [] : steps.map(width => ({
    width, query: window.matchMedia(`(min-width: ${width}px)`)
  }))
  return {
    subscribe(changed: () => void) {
      for (const { query } of columns) query.addEventListener('change', changed)
      return () => {
        for (const { query } of columns) query.removeEventListener('change', changed)
      }
    },
    current: () => columns.find(({ query }) => query.matches)?.width ?? 0
  }
}
const pointerLayout = watchLayout(pointerSteps)
const touchLayout = watchLayout(touchSteps)
const input = () => touchScreen?.matches || navigator.maxTouchPoints > 0 ? touch : desktop

/** The content security policy forbids inline style elements, including those from Base UI. */
export function Providers({ children }: { children: ReactNode }) {
  const density = useSyncExternalStore(subscribeInput, input, () => touch)
  const { subscribe, current } = density.compact ? pointerLayout : touchLayout
  const layout = useSyncExternalStore(subscribe, current, () => 0)
  useLayoutEffect(() => {
    const root = document.documentElement
    function keyboard(event: KeyboardEvent) {
      if (event.key === 'Tab' || (event.key.startsWith('Arrow') &&
          !(event.target instanceof Element && event.target.closest('input, textarea, [contenteditable]')))) root.setAttribute('data-keyboard', '')
    }
    const pointer = () => root.removeAttribute('data-keyboard')
    document.addEventListener('keydown', keyboard, true)
    document.addEventListener('pointerdown', pointer, true)
    const { style } = root
    for (const [key, value] of Object.entries(palette)) style.setProperty('--mitte-' + key, value)
    return () => {
      document.removeEventListener('keydown', keyboard, true)
      document.removeEventListener('pointerdown', pointer, true)
    }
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
      <Density.Provider value={density}>
        <Layout.Provider value={layout}>{children}</Layout.Provider>
      </Density.Provider>
    </CSPProvider>
  )
}
