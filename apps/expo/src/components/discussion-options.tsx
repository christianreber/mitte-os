import { Alert, Platform } from 'react-native'

import { IconButton } from './button'

export type DiscussionOptionsProps = {
  label: string; busy?: boolean
  items: { label: string; icon: 'document' | 'bell' | 'warning'; toggle: () => void }[]
}

export function DiscussionOptions({ label, busy, items }: DiscussionOptionsProps) {
  function show() {
    const actions = items.map(({ label, toggle }) => ({ text: label, onPress: toggle }))
    // Android alerts have three slots. Back and tapping outside must always dismiss the menu.
    const cancel = { text: 'Abbrechen', style: 'cancel' } as const
    Alert.alert(label, undefined, Platform.OS === 'android' && actions.length === 3 ? actions : [...actions, cancel], { cancelable: true })
  }
  return <IconButton label={label} icon="more" disabled={busy} onPress={show} />
}
