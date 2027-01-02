import { StyleSheet } from 'react-native'
import type { ReactNode } from 'react'
import { KeyboardStickyView } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { colors, spacing } from '@/theme/tokens'

/** Moves with the keyboard frame by frame. The keyboard already covers the bottom inset. */
export function ComposerDock({ children }: { children: ReactNode }) {
  const { bottom } = useSafeAreaInsets()
  const rest = Math.max(bottom, spacing.sm)
  return (
    <KeyboardStickyView offset={{ closed: 0, opened: rest - spacing.sm }} style={[styles.dock, { paddingBottom: rest }]}>
      {children}
    </KeyboardStickyView>
  )
}
const styles = StyleSheet.create({
  dock: { backgroundColor: colors.background, paddingHorizontal: spacing.md, paddingTop: spacing.sm }
})
