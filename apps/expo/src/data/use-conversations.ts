import { selectConversations } from '@/domain/conversations'

import { useSelection } from './workspace'

const rooms = selectConversations()

export function useConversations() {
  return useSelection(({ profile, data }) => rooms(profile, data)) ?? []
}
