import { useLocalSearchParams } from 'expo-router'

import { TaskDetailScreen } from '@/screens/task-detail'

export default function TaskDetail() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <TaskDetailScreen key={id} id={id} />
}
