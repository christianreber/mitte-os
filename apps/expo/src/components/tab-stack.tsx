import { Stack } from 'expo-router'

import { colors } from '@/theme/tokens'

import { headerOptions } from './header-options'
import { MenuButton } from './navigation-layout'

export default function TabStack() {
  return (
    <Stack screenOptions={({ route }) => ({
      ...headerOptions,
      headerShown: route.name !== 'home',
      headerLargeTitle: true,
      headerLargeTitleStyle: { color: colors.text },
      headerLeft: () => <MenuButton />,
      headerBackVisible: true
    })} />
  )
}
