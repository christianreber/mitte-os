import type { ReactNode } from 'react'
import { useWindowDimensions } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardProvider } from 'react-native-keyboard-controller'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { nativeLayoutStep } from '@/theme/layout'
import { Layout } from '@/theme/morning'

export function Providers({ children }: { children: ReactNode }) {
  const { width, fontScale } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <Layout.Provider value={nativeLayoutStep(width, insets, fontScale)}>{children}</Layout.Provider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  )
}
