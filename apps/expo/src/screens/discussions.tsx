import { router } from 'expo-router'
import type { Href } from 'expo-router'
import { useState } from 'react'

import { DiscussionRow } from '@/components/discussion-row'
import { Chips, Empty } from '@/components/list'
import { ListPage } from '@/components/page'
import { useWorkspace } from '@/data/workspace'
import { filterDiscussions } from '@/domain/discussions'
import type { DiscussionFilter } from '@/domain/discussions'
import { isWeb } from '@/theme/tokens'

const filters: { value: DiscussionFilter; label: string; path?: string }[] = [
  { value: 'open', label: 'Offene Fragen', path: '/questions' },
  { value: 'mine', label: 'Von mir erstellt' },
  { value: 'closed', label: 'Abgeschlossen', path: '/closed' },
  { value: 'introductions', label: 'Vorstellungen', path: '/questions/introductions' }
]

export function DiscussionsScreen({ initialFilter = 'open' }: { initialFilter?: DiscussionFilter }) {
  const { data, profile } = useWorkspace()
  const [filter, setFilter] = useState(initialFilter)
  function change(next: DiscussionFilter) {
    const path = filters.find(entry => entry.value === next)?.path
    if (isWeb && path) router.replace(path as Href)
    setFilter(next)
  }
  return (
    <ListPage
      title="Diskussionen" large data={filterDiscussions(profile.projektprobe ? data.fragen.filter(q => !q.projekt) : data.fragen, filter, profile.name)} keyOf={entry => entry.id}
      actions={[{ label: 'Neue Frage', icon: 'add', onPress: () => router.push('/question/new') }]}
      top={<Chips label="Diskussionen filtern" options={filters} value={filter} onChange={change} />}
      empty={<Empty icon="discussions" text={filter === 'closed' ? 'Noch keine abgeschlossenen Fragen' : 'Keine offenen Fragen'} />}
      renderItem={({ item }) => <DiscussionRow discussion={item} />}
    />
  )
}
