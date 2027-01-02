import { useState } from 'react'
import { Switch, View } from 'react-native'

import { isDesktop, preferences, savePreference, usePreferences, type Category } from '@/data/browser-notices'
import { getWorkspace, useWorkspace } from '@/data/workspace'
import { morning } from '@/theme/morning'

import { T } from './text'

export default function BrowserSettings() {
  const { profile: { id } } = useWorkspace()
  const enabled = usePreferences(id)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const labels = { nachrichten: 'Direkt- und Gruppennachrichten', posteingang: 'Hinweise im Posteingang' }
  if (isDesktop) return <T muted>Systembenachrichtigungen verwaltest du im Menü „Mitte“.</T>
  if (typeof Notification !== 'function') return <T muted>Dieser Browser unterstützt keine Systembenachrichtigungen.</T>

  async function toggle(kind: Category, on: boolean) {
    setPending(true)
    setError('')
    try {
      if (on && Notification.permission !== 'granted' && await Notification.requestPermission() !== 'granted') {
        return setError('Bitte erlaube Systembenachrichtigungen in den Browser-Einstellungen.')
      }
      const current = getWorkspace()
      if (current.phase === 'ready' && current.profile.id === id) savePreference(id, kind, on)
    } catch {
      setError('Die Einstellung konnte in diesem Browser nicht gespeichert werden.')
    } finally { setPending(false) }
  }
  return <View style={{ gap: 12 }}>
    <T variant="heading" role="heading" aria-level={2}>Systembenachrichtigungen im Browser</T>
    {preferences.map(kind => <View key={kind} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <T style={{ flex: 1 }}>{labels[kind]}</T>
      <Switch accessibilityLabel={"Browser – " + labels[kind]} value={enabled[kind]} disabled={pending}
        trackColor={{ true: morning.accent, false: morning.badge }} thumbColor={morning.white}
        onValueChange={value => toggle(kind, value)} />
    </View>)}
    <T muted variant="small">Solange ein MITTE-OS-Tab geöffnet ist. Nachrichtentexte werden nicht angezeigt.</T>
    {!!error && <T role="alert">{error}</T>}
  </View>
}
