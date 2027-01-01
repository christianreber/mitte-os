import { Stack } from 'expo-router'

import { useMorning } from '@/theme/morning'

import { headerOptions } from './header-options'
import { useLocalNotifications } from './local-notifications'
import { NavigationLayout } from './navigation-layout'
import { MenuButton } from './workspace-header'

const modals = new Set(['task/new', 'question/new', 'messages/new'])

export function AppNavigator() {
  useLocalNotifications()
  const { phone } = useMorning()
  return (
    <NavigationLayout>
      <Stack screenOptions={({ route }) => ({
        ...headerOptions,
        headerBackButtonDisplayMode: 'minimal',
        ...(modals.has(route.name) ? { presentation: 'modal' as const } : !phone && {
          headerLeft: () => <MenuButton />,
          headerBackVisible: true
        })
      })}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'MITTE OS' }} />
      </Stack>
    </NavigationLayout>
  )
}
