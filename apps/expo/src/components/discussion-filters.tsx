import { useMemo } from 'react'

import { useSelection } from '@/data/workspace'
import { inTopic, savedDiscussions } from '@/domain/discussion-workflow'
import { filterDiscussions, type DiscussionFilter } from '@/domain/discussions'

export type Filter = DiscussionFilter | 'saved'
export const filters = [
  { value: 'open', label: 'Offene Fragen' },
  { value: 'mine', label: 'Von mir erstellt' },
  { value: 'closed', label: 'Abgeschlossen' },
  { value: 'saved', label: 'Gespeichert' },
  { value: 'introductions', label: 'Vorstellungen' }
] satisfies { value: Filter; label: string }[]

export function questionsPath(filter: Filter, id: number, topic: string) {
  if (filter === 'mine') return '/questions/created/' + id
  if (filter === 'introductions') return '/questions/introductions'
  const path = filter === 'open' ? '/questions' : filter === 'closed' ? '/closed' : '/saved'
  return path + (topic ? '/' + topic : '')
}

export function useQuestions(filter: Filter, topic: string, author?: string) {
  const name = useSelection(state => state.profile.name)
  const discussions = useSelection(state => state.data.fragen)
  const saved = useSelection(state => filter === 'saved' ? state.profile.persoenlich?.gemerkt : undefined)
  return useMemo(() => {
    if (!discussions || !name) return []
    if (filter === 'saved') return savedDiscussions(discussions, saved ?? [], topic)
    return filterDiscussions(discussions, filter, author ?? name).filter(entry => inTopic(entry, topic))
  }, [discussions, filter, name, author, saved, topic])
}
