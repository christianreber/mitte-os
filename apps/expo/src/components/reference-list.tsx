import { ScrollView } from 'react-native'

import type { Reference } from '@/domain/references'

import { Button } from './button'

export type ReferenceProps = {
  id: string
  matches: Reference[]
  active: number
  choose: (index: number) => void
  mark: (index: number) => void
}

export function ReferenceList({ matches, choose }: ReferenceProps) {
  return <ScrollView keyboardShouldPersistTaps="always" style={{ maxHeight: 180 }}>
    {matches.map((entry, index) => <Button key={entry.href} label={entry.title} variant="plain" onPress={() => choose(index)} />)}
  </ScrollView>
}
