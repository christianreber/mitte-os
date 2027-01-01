import { useLocalSearchParams } from 'expo-router'

import { ProjectDetailScreen } from '@/screens/project-detail'

export default function ProjectDetail() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>()
  return <ProjectDetailScreen key={id + tab} id={id} initialTab={tab === 'questions' ? 'open' : tab === 'decisions' ? 'decisions' : 'tasks'} />
}
