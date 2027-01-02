import { useState } from 'react'

import { startCall } from '@/data/start-call'
import { useMembers, useSelection } from '@/data/workspace'
import { morning, useMorning } from '@/theme/morning'

import { Button } from './button'
import type { CallButtonProps } from './call-button'
import { Icon } from './icon'
import { showError } from './notice'

export function CallButton({ name, recipient, labelled, onError }: CallButtonProps) {
  const { compact } = useMorning()
  const [calling, setCalling] = useState(false)
  const account = useSelection(({ profile }) => profile.id)
  const available = useSelection(({ profile }) => profile.konferenz === 'lokal' || profile.konferenz === 'cloud')
  const members = useMembers()
  // Direct messages identify a person by name. Offline recipients can still receive a missed call.
  const peer = recipient ?? members.find(member => member.name === name && member.status === 'aktiv')?.konto
  if (!account || !peer || peer === account) return null

  async function call() {
    if (!available || calling || !account || !peer) return
    setCalling(true)
    onError?.()
    try {
      const error = await startCall(account, peer)
      if (error) (onError ?? showError)(error)
    } finally { setCalling(false) }
  }

  if (labelled) return <Button label="Anrufen" icon="phone" variant="secondary" busy={calling} disabled={!available} onPress={call} />
  const label = name + ' anrufen'
  return (
    <button type="button" className="action" disabled={calling || !available} aria-label={label}
      title={available ? label : 'MITTE Video ist hier nicht eingerichtet.'} onClick={call}
      style={!available ? { opacity: 0.45, cursor: 'not-allowed' } : undefined}>
      <Icon name="phone" color={morning.muted} size={compact ? 18 : 20} />
    </button>
  )
}
