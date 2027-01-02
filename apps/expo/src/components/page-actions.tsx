import { Stack } from 'expo-router'
import { View } from 'react-native'

import { colors } from '@/theme/tokens'

import { IconButton } from './button'
import type { PageAction } from './page'

export function PageActions({ actions }: { actions: PageAction[] }) {
  if (!actions.length) return null
  return (
    <Stack.Screen options={{
      headerRight: () => (
        <View style={{ flexDirection: 'row' }}>
          {actions.map(action =>
            <IconButton key={action.label} label={action.label} icon={action.icon} color={colors.accent} onPress={action.onPress} />)}
        </View>
      )
    }} />
  )
}
