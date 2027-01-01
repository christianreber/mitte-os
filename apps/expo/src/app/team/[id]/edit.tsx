import { useLocalSearchParams } from 'expo-router'

import { TeamEditor } from '@/screens/on-demand'

export default function EditTeam() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <TeamEditor key={id} id={id} />
}
