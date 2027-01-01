import { useLocalSearchParams } from 'expo-router'

import { TaskEditor } from '@/screens/task-editor'

export default function EditTask() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <TaskEditor key={id} id={id} />
}
