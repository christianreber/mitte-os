import { router, Stack } from 'expo-router'
import { useEffect, type ReactNode } from 'react'
import { KeyboardAvoidingView, Platform, StyleSheet } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { usePanels } from '@/components/morning-panel'
import { WorkspaceHeader } from '@/components/workspace-header'
import { WorkspaceInbox } from '@/components/workspace-inbox'
import { WorkspaceSearch } from '@/components/workspace-search'
import { morning } from '@/theme/morning'
import { isWeb } from '@/theme/tokens'

// Direct links use the same content. Following a result pushes the detail above this page.
const keepPage = () => {}
const dismiss = () => router.canGoBack() ? router.back() : router.replace('/home')

function DiscoveryPage({ title, children }: { title: string; children: ReactNode }) {
  const { top, bottom } = useSafeAreaInsets()
  const { active } = usePanels()
  useEffect(() => {
    if (!isWeb) return
    document.title = title + ' · MITTE OS'
    if (active) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented) dismiss()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [title, active])
  return (
    <>
      {isWeb && <WorkspaceHeader title={title} />}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.page, { paddingTop: isWeb ? 0 : top, paddingBottom: bottom }]}>
        {!isWeb && <Stack.Screen options={{ title, headerShown: false }} />}
        {children}
      </KeyboardAvoidingView>
    </>
  )
}

export function InboxScreen() {
  return (
    <DiscoveryPage title="Posteingang">
      <WorkspaceInbox standalone close={keepPage} dismiss={dismiss} />
    </DiscoveryPage>
  )
}

export function SearchScreen() {
  return (
    <DiscoveryPage title="Suche">
      <WorkspaceSearch standalone close={keepPage} dismiss={dismiss} />
    </DiscoveryPage>
  )
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 0, width: '100%', maxWidth: 700, alignSelf: 'center', backgroundColor: morning.background }
})
