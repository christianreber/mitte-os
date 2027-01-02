import { useRoute } from 'expo-router'
import { createContext, useContext, useLayoutEffect, useRef, type ComponentRef, type RefObject } from 'react'
import type { ScrollView } from 'react-native'

type Scroll = RefObject<ComponentRef<typeof ScrollView> | null> | null
/** Lists remember the opened row. Every other page only needs its scroll offset. */
export type Place = { row?: string; top: number }
export const Places = createContext<Map<string, Place> | null>(null)

export function keepPlace(places: Map<string, Place>, key: string, place: Place) {
  places.delete(key)
  if (places.size >= 32) places.delete(places.keys().next().value!)
  places.set(key, place)
}

const node = (scroll: Scroll) => scroll?.current?.getScrollableNode() as HTMLElement | undefined

/** Returns to the same offset on Back. Call the result whenever the content changes its size. */
export function usePlace(scroll: Scroll) {
  const { key } = useRoute()
  const places = useContext(Places)
  const pending = useRef({ top: 0, reached: 0 })
  function restore() {
    const view = node(scroll)
    const { top, reached } = pending.current
    if (!view || !top) return
    // Comments and events can load later. Stop as soon as someone scrolls on their own.
    if (Math.abs(view.scrollTop - reached) < 1) view.scrollTop = top
    else pending.current.top = 0
    pending.current.reached = view.scrollTop
    if (view.scrollTop > top - 1) pending.current.top = 0
  }
  useLayoutEffect(() => {
    const view = node(scroll)
    if (!view || !places) return
    pending.current = { top: places.get(key)?.top ?? 0, reached: view.scrollTop }
    restore()
    return () => keepPlace(places, key, { top: view.scrollTop })
    // Save when leaving the page, not on every scroll event.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return restore
}
