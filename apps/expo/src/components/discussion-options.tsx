import { Alert, type AlertButton } from 'react-native'

import { IconButton } from './button'

export type ReplyActions = { onEdit?: () => void; onDelete?: () => void }
export type DiscussionOptionsProps = { label: string; reply?: ReplyActions; onReport?: () => void }

export function DiscussionOptions({ label, reply, onReport }: DiscussionOptionsProps) {
  function show() {
    const actions: AlertButton[] = []
    if (reply?.onEdit) actions.push({ text: 'Bearbeiten', onPress: reply.onEdit })
    if (onReport) actions.push({ text: 'Melden', onPress: onReport })
    if (reply?.onDelete) actions.push({ text: 'Löschen', style: 'destructive', onPress: reply.onDelete })
    actions.push({ text: 'Abbrechen', style: 'cancel' })
    Alert.alert(label, undefined, actions, { cancelable: true })
  }
  return <IconButton label={label} icon="more" onPress={show} />
}
