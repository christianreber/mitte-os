import { useRef, type ComponentRef } from 'react'
import type { ScrollView } from 'react-native'

import { PageScroll } from '@/components/anchor'
import { MessagePreview } from '@/components/message-preview'
import { WorkspaceHeader } from '@/components/workspace-header'
import { HomeScreen } from '@/screens/home'

export default function Home() {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null)
  return (
    <PageScroll.Provider value={scroll}>
      <WorkspaceHeader />
      <HomeScreen />
      <MessagePreview />
    </PageScroll.Provider>
  )
}
