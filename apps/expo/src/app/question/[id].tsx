import { useLocalSearchParams } from 'expo-router'

import { DiscussionDetailScreen } from '@/screens/discussion-detail'

export default function DiscussionDetail() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <DiscussionDetailScreen key={id} id={id} />
}
