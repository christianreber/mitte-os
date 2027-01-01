import { useLocalSearchParams } from 'expo-router'

import { ProjectEditor } from '@/screens/project-editor'

export default function EditProject() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <ProjectEditor key={id} id={id} />
}
