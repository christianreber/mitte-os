import { buildConversations } from '@/domain/conversations'

import { useWorkspace } from './workspace'

export function useConversations() {
  const { data, profile } = useWorkspace()
  // Bots accept no direct messages, so they get no conversation of their own.
  const active = data.konten.filter(member => member.status === 'aktiv' && !member.bot).map(member => member.name)
  return buildConversations(profile, data.nachrichten, active)
}
