import { router } from 'expo-router'
import { useState } from 'react'

import { useSelection } from '@/data/workspace'
import type { EventSource } from '@/domain/events'
import { isWeb } from '@/theme/tokens'

import { ComposerOptions } from './composer-options'
import { AttachPoll, type PollAttachment } from './poll-attachment'

export type ComposerActions = {
  source?: EventSource
  meetings?: { visible: boolean; toggle: () => void }
  poll?: PollAttachment
  addPoll?: () => void
}

export type ComposerOption = {
  label: string
  icon: 'document' | 'poll' | 'calendar' | 'history'
  run: () => void
}

type Props = ComposerActions & { attach: () => void; disabled?: boolean }

export function ComposerMenu({ attach, disabled, poll, addPoll, source, meetings }: Props) {
  const scheduling = useSelection(state => !!state.profile.konferenz)
  const [editing, setEditing] = useState(false)
  const options: ComposerOption[] = [
    { label: isWeb ? 'Datei anhängen' : 'Bild anhängen', icon: 'document', run: attach }
  ]
  // Opening posts use their own inline poll form. Replies and messages edit a temporary copy.
  const edit = poll ? () => setEditing(true) : addPoll
  if (edit) options.push({ label: poll?.value ? 'Umfrage bearbeiten' : 'Umfrage hinzufügen', icon: 'poll', run: edit })
  if (source?.id && scheduling) {
    options.push({ label: 'Termin planen', icon: 'calendar', run: () => router.push({
      pathname: '/events', params: { source: source.art, entry: source.id }
    }) })
    if (meetings) options.push({
      label: meetings.visible ? 'Termine ausblenden' : 'Termine im Gespräch', icon: 'history', run: meetings.toggle
    })
  }
  return <>
    <ComposerOptions options={options} disabled={disabled} />
    {poll && editing && <AttachPoll poll={poll} disabled={disabled} close={() => setEditing(false)} />}
  </>
}
