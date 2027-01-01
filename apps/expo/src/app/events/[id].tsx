import { useLocalSearchParams } from 'expo-router'

import { EventDetailScreen } from '@/screens/event-detail'

export default function EventDetail() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <EventDetailScreen key={id} id={id} />
}
