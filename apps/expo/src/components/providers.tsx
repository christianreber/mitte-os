import type { ReactNode } from 'react'
import { useWindowDimensions } from 'react-native'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { KeyboardProvider } from 'react-native-keyboard-controller'

import { Layout, touchSteps } from '@/theme/morning'

export function Providers({ children }: { children: ReactNode }) {
  const { width } = useWindowDimensions()
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <Layout.Provider value={touchSteps.find(step => width >= step) ?? 0}>{children}</Layout.Provider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  )
}
