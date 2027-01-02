import { useLocalSearchParams } from 'expo-router'

import { ApplicationDetailScreen } from '@/screens/on-demand'

export default function ApplicationDetail() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <ApplicationDetailScreen key={id} id={id} />
}
