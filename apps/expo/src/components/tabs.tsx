import { NativeTabs } from 'expo-router/native-tabs'

/** Preserve the native stacks and deep links. Only the shared menu is visible. */
export function AppTabs() {
  return (
    <NativeTabs hidden>
      <NativeTabs.Trigger name="(home)" disableAutomaticContentInsets />
      <NativeTabs.Trigger name="(tasks)" />
      <NativeTabs.Trigger name="(discussions)" />
      <NativeTabs.Trigger name="(messages)" />
      <NativeTabs.Trigger name="(more)" />
    </NativeTabs>
  )
}
