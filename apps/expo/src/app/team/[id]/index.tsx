import { useLocalSearchParams } from 'expo-router'

import { TeamDetailScreen } from '@/screens/teams'

export default function TeamDetail() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <TeamDetailScreen key={id} id={id} />
}
