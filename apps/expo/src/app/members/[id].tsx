import { useLocalSearchParams } from 'expo-router'

import { MemberDetailScreen } from '@/screens/on-demand'

export default function MemberDetail() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <MemberDetailScreen key={id} id={id} />
}
