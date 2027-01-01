import { useLocalSearchParams } from 'expo-router'

import { TeamEditor } from '@/screens/team-editor'

export default function EditTeam() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <TeamEditor key={id} id={id} />
}
