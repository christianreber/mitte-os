import { useLocalSearchParams } from 'expo-router'

import { ProjectEditor } from '@/screens/on-demand'

export default function EditProject() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <ProjectEditor key={id} id={id} />
}
