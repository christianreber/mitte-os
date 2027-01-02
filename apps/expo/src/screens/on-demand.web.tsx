import { usePathname } from 'expo-router'
import { lazy, Suspense, useState, type ComponentType } from 'react'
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
  let Loaded: ComponentType<Props> | undefined
  const preload = async () => { Loaded = await load() }
  function DeferredScreen(props: Props) {
    // A preloaded screen paints at once. Never switch components while it is mounted.
    const [Current] = useState(() => Loaded ?? Screen)
    return (
      <Suspense fallback={<LoadingScreen />}>
        <Current {...props} />
      </Suspense>
    )
  }
  return Object.assign(DeferredScreen, { preload })
}

export const ConsentScreen = deferred(async () => (await import('./consent')).ConsentScreen)
export const NewApplicationScreen = deferred(async () => (await import('./applications')).NewApplicationScreen)
export const ApplicationDetailScreen = deferred(async () => (await import('./application-detail')).ApplicationDetailScreen)
// Opening an entry must not blank the workspace while its code loads.
export const ApplicationsScreen = deferred(async () => {
  void ApplicationDetailScreen.preload().catch(() => undefined)
  return (await import('./applications')).ApplicationsScreen
})
export const InviteMemberScreen = deferred(async () => (await import('./invite-member')).InviteMemberScreen)
export const MemberDetailScreen = deferred(async () => (await import('./member-detail')).MemberDetailScreen)
export const NewConversationScreen = deferred(async () => (await import('./new-conversation')).NewConversationScreen)
export const DecisionScreen = deferred(async () => (await import('./decision')).DecisionScreen)
export const ResolutionScreen = deferred(async () => (await import('./decision')).ResolutionScreen)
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
export const ProfileScreen = deferred(async () => (await import('./account')).ProfileScreen)
export const SecurityScreen = deferred(async () => (await import('./account')).SecurityScreen)
export const NotificationScreen = deferred(async () => (await import('./account')).NotificationScreen)
export const UpdatesScreen = deferred(async () => (await import('./about')).UpdatesScreen)
export const AboutScreen = deferred(async () => (await import('./about')).AboutScreen)
export const AppDownloads = deferred(async () => (await import('@/components/app-downloads')).AppDownloads)

/** Called when the settings open, so choosing an entry paints without a loading state. */
export function preloadSettings() {
  for (const screen of [ProfileScreen, SecurityScreen, NotificationScreen, UpdatesScreen, AboutScreen, AppDownloads]) void screen.preload().catch(() => undefined)
}
