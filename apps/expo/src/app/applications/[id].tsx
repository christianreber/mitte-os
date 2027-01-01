import { useLocalSearchParams } from 'expo-router'

import { ApplicationDetailScreen } from '@/screens/application-detail'

export default function ApplicationDetail() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <ApplicationDetailScreen key={id} id={id} />
}
