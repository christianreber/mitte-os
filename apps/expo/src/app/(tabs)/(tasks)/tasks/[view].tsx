import { useLocalSearchParams } from 'expo-router'

import { TasksScreen, taskFilterFromPath } from '@/screens/tasks'
import { MissingScreen } from '@/screens/missing'

export default function FilteredTasks() {
  const { view } = useLocalSearchParams<{ view: string }>()
  const filter = taskFilterFromPath(view)
  return filter ? <TasksScreen key={view} initialFilter={filter} /> : <MissingScreen text="Diese Seite gibt es nicht." />
}
