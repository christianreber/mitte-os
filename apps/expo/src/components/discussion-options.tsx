import { Alert } from 'react-native'

import { IconButton } from './button'

export type DiscussionOptionsProps = { label: string; onReport: () => void }

export function DiscussionOptions({ label, onReport }: DiscussionOptionsProps) {
  function show() {
    Alert.alert(label, undefined, [
      { text: 'Melden', onPress: onReport },
      { text: 'Abbrechen', style: 'cancel' }
    ], { cancelable: true })
  }
  return <IconButton label={label} icon="more" onPress={show} />
}
