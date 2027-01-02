import { usePathname } from 'expo-router'
import { lazy, Suspense, type ComponentType } from 'react'
import { ActivityIndicator } from 'react-native'

import { WorkspaceHeader } from '@/components/workspace-header'
import { morning } from '@/theme/morning'

// A cold library navigation must retain the inbox and presence controls
// while its code is in flight, including on direct links to articles.
function LoadingScreen() {
  const section = usePathname().split('/')[1]
  return <>
    {section === 'library' && <WorkspaceHeader title="Dokumentation" />}
    <ActivityIndicator style={{ flex: 1 }} color={morning.accent} accessibilityLabel="Ansicht laden" />
  </>
}

// Split less frequent screens at their existing module boundaries. A rejected
// download must also be retryable through the normal route error boundary.
function deferred<Props extends object>(load: () => Promise<ComponentType<Props>>) {
  function create() {
    return lazy(async () => {
      try { return { default: await load() } }
      catch (error) {
        Screen = create()
        throw error
      }
    })
  }
  let Screen = create()
  return function DeferredScreen(props: Props) {
    return (
      <Suspense fallback={<LoadingScreen />}>
        <Screen {...props} />
      </Suspense>
    )
  }
}

export const ConsentScreen = deferred(async () => (await import('./consent')).ConsentScreen)
export const ApplicationsScreen = deferred(async () => (await import('./applications')).ApplicationsScreen)
export const NewApplicationScreen = deferred(async () => (await import('./applications')).NewApplicationScreen)
export const ApplicationDetailScreen = deferred(async () => (await import('./application-detail')).ApplicationDetailScreen)
export const InviteMemberScreen = deferred(async () => (await import('./invite-member')).InviteMemberScreen)
export const NewConversationScreen = deferred(async () => (await import('./new-conversation')).NewConversationScreen)
export const LibraryScreen = deferred(async () => (await import('./library')).LibraryScreen)
export const FeedbackScreen = deferred(async () => (await import('./library')).FeedbackScreen)
export const ArticleScreen = deferred(async () => (await import('./library')).ArticleScreen)
export const TicketScreen = deferred(async () => (await import('./library')).TicketScreen)
export const EntryEditor = deferred(async () => (await import('./library')).EntryEditor)
export const TaskEditor = deferred(async () => (await import('./task-editor')).TaskEditor)
export const ProjectEditor = deferred(async () => (await import('./project-editor')).ProjectEditor)
export const TeamEditor = deferred(async () => (await import('./team-editor')).TeamEditor)
export const DiscussionEditor = deferred(async () => (await import('./discussion-editor')).DiscussionEditor)
export const RoadmapScreen = deferred(async () => (await import('./roadmap')).RoadmapScreen)
export const EventEditor = deferred(async () => (await import('./event-editor.tsx')).EventEditor)
