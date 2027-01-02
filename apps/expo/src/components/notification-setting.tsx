import * as Notifications from 'expo-notifications'
import { AndroidImportance } from 'expo-notifications'
import { useEffect, useState } from 'react'
import { AppState, Linking } from 'react-native'

import { Icon } from '@/components/icon'
import { Row } from '@/components/list'

/** Asks for permission only when the person taps the row, never on launch. */
export function NotificationSetting() {
  const [permission, setPermission] = useState<Notifications.NotificationPermissionsStatus>()
  useEffect(() => {
    const read = () => { void Notifications.getPermissionsAsync().then(setPermission).catch(() => undefined) }
    read()
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') read() })
    return () => subscription.remove()
  }, [])
  if (!permission) return null

  async function change() {
    if (permission!.granted || !permission!.canAskAgain) return void Linking.openSettings()
    // Android only shows the question once a channel exists.
    if (process.env.EXPO_OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', { name: 'Neuigkeiten', importance: AndroidImportance.DEFAULT })
    }
    setPermission(await Notifications.requestPermissionsAsync())
  }
  return (
    <Row title="Mitteilungen" leading={<Icon name="bell" />} onPress={() => { void change().catch(() => undefined) }}
      subtitle={permission.granted ? 'Eingeschaltet, solange die App läuft' : 'Ausgeschaltet'} />
  )
}
