import { Alert } from 'react-native'

import { IconButton } from './button'

export type DiscussionOptionsProps = { busy: boolean; items: { label: string; icon: 'document' | 'bell'; toggle: () => void }[] }

export function DiscussionOptions({ busy, items }: DiscussionOptionsProps) {
  function show() {
    Alert.alert('Diskussion', undefined, [
      ...items.map(({ label, toggle }) => ({ text: label, onPress: toggle })),
      { text: 'Abbrechen', style: 'cancel' }
    ])
  }
  return <IconButton label="Diskussionsoptionen" icon="more" disabled={busy} onPress={show} />
}
