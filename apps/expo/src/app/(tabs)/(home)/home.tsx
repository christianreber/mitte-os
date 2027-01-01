import { MessagePreview } from '@/components/message-preview'
import { WorkspaceHeader } from '@/components/navigation-layout'
import { HomeScreen } from '@/screens/home'

export default function Home() {
  return (
    <>
      <WorkspaceHeader />
      <HomeScreen />
      <MessagePreview />
    </>
  )
}
