import { useLocalSearchParams } from 'expo-router'

import { ProjectDetailScreen } from '@/screens/project-detail'

export default function ProjectDetail() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <ProjectDetailScreen key={id} id={id} />
}
