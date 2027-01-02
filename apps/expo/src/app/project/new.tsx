import { useLocalSearchParams } from 'expo-router'

import { ProjectEditor } from '@/screens/on-demand'

export default function NewProject() {
  const { decision, team } = useLocalSearchParams<{ decision?: string; team?: string }>()
  return <ProjectEditor key={decision ?? team} decision={decision} team={team} />
}
