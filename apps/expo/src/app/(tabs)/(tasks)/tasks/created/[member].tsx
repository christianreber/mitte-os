import { useLocalSearchParams } from 'expo-router'

import { TasksScreen } from '@/screens/tasks'

export default function CreatedTasks() {
  const { member } = useLocalSearchParams<{ member: string }>()
  return <TasksScreen key={member} initialFilter="created" member={Number(member)} />
}
