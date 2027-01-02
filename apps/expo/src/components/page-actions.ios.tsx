import { Stack } from 'expo-router'

import { icons } from './icon-names'
import type { PageAction } from './page'

/** Real bar button items, so the system applies its own material and spacing. */
export function PageActions({ actions }: { actions: PageAction[] }) {
  if (!actions.length) return null
  return (
    <Stack.Toolbar placement="right">
      {actions.map(action => (
        <Stack.Toolbar.Button key={action.label} icon={icons[action.icon].ios} accessibilityLabel={action.label} onPress={action.onPress} />
      ))}
    </Stack.Toolbar>
  )
}
