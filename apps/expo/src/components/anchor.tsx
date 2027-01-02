import { createContext, useContext, useEffect, useRef, type ComponentRef, type ReactNode, type RefObject } from 'react'
import { ScrollView, View } from 'react-native'

import { colors, radius } from '@/theme/tokens'

export const PageScroll = createContext<RefObject<ComponentRef<typeof ScrollView> | null> | null>(null)

/** A linked comment is often nested within a section. Measure from the content, not its parent. */
export function Anchor({ active, highlight = true, children }: { active: boolean; highlight?: boolean; children: ReactNode }) {
  const page = useContext(PageScroll)
  const target = useRef<ComponentRef<typeof View>>(null)
  const mounted = useRef(false)
  useEffect(() => {
    // Going back has already restored the reading position. Do not jump to the comment again.
    const view = page?.current?.getScrollableNode() as { scrollTop?: number } | undefined
    const returned = !mounted.current && !!view?.scrollTop
    mounted.current = true
    if (!active || returned) return
    const handle = requestAnimationFrame(() => {
      const inner = page?.current?.getInnerViewRef()
      if (target.current && inner) target.current.measureLayout(inner, (_, y) => {
        page?.current?.scrollTo({ y: Math.max(0, y - 16), animated: false })
      })
    })
    return () => cancelAnimationFrame(handle)
  }, [active, page])
  return <View ref={target} collapsable={false} style={active && highlight && { backgroundColor: colors.accentSoft, borderRadius: radius.md }}>{children}</View>
}
