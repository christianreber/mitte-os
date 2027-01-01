import { useLocalSearchParams } from 'expo-router'

import { DevelopmentScreen } from '@/screens/on-demand'

export default function Session() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <DevelopmentScreen id={id} />
}
