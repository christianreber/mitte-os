import { AESEncryptionKey, AESSealedData, aesDecryptAsync, aesEncryptAsync } from 'expo-crypto'
import { File, Paths } from 'expo-file-system'
import * as SecureStore from 'expo-secure-store'
import { AppState } from 'react-native'

import { serverOrigin } from './config'

const key = 'mitte.expo.writing.v1.' + serverOrigin.replace(/[^\w.-]/g, '_')
const file = new File(Paths.document, key)
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY }
let pending = Promise.resolve()

async function save(raw: string | null) {
  if (!raw) {
    try { if (file.exists) file.delete() }
    finally { await SecureStore.deleteItemAsync(key, options) }
    return
  }
  const secret = await SecureStore.getItemAsync(key, options)
  const cipher = secret ? await AESEncryptionKey.import(secret, 'base64') : await AESEncryptionKey.generate()
  if (!secret) await SecureStore.setItemAsync(key, await cipher.encoded('base64'), options)
  const sealed = await aesEncryptAsync(new TextEncoder().encode(raw), cipher)
  file.write(await sealed.combined())
}

// Serialize writes with deletion so an older asynchronous save cannot outlive logout.
export const draftStorage = {
  async read() {
    await pending
    try {
      if (!file.exists || file.size > 4_000_100) return null
      const secret = await SecureStore.getItemAsync(key, options)
      if (!secret) return null
      const cipher = await AESEncryptionKey.import(secret, 'base64')
      const data = AESSealedData.fromCombined(await file.bytes())
      return new TextDecoder().decode(await aesDecryptAsync(data, cipher))
    } catch { return null }
  },
  write(raw: string | null) {
    pending = pending.then(() => save(raw)).catch(() => { /* Keep writing in memory when the device is locked. */ })
  },
  onHide(flush: () => void) {
    const subscription = AppState.addEventListener('change', state => { if (state !== 'active') flush() })
    return () => subscription.remove()
  }
}
