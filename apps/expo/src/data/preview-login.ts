import { fromByteArray } from 'base64-js'
import * as Crypto from 'expo-crypto'
import { openAuthSessionAsync } from 'expo-web-browser'

import { previewOrigin } from '@/domain/native-origin'

import { serverOrigin } from './config'
import { request } from './http'
import { getWorkspace, synchronize, workspaceSession } from './workspace'

const returnUrl = 'mitte-expo://dev-login/'
const urlSafe = (value: string) => value.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const nonce = async () => urlSafe(fromByteArray(await Crypto.getRandomBytesAsync(32)))
let inProgress = false

/** Neither the verifier nor a session is passed through the browser or deep link. */
export async function previewLogin(): Promise<'done' | 'cancel' | 'error'> {
  if (inProgress || serverOrigin !== previewOrigin || getWorkspace().phase !== 'signedOut') return 'error'
  const generation = workspaceSession()
  inProgress = true
  try {
    const verifier = await nonce()
    const state = await nonce()
    const challenge = urlSafe(await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
      encoding: Crypto.CryptoEncoding.BASE64
    }))
    const start = previewOrigin + '/__preview/app/start?code_challenge=' + challenge + '&state=' + state
    const result = await openAuthSessionAsync(start, returnUrl, { preferEphemeralSession: true })
    if (result.type !== 'success') return 'cancel'
    const prefix = returnUrl + '#state=' + state + '&code='
    if (!result.url.startsWith(prefix)) return 'error'
    const code = result.url.slice(prefix.length)
    if (!/^[\w-]{43}$/.test(code) || getWorkspace().phase !== 'signedOut' || workspaceSession() !== generation) return 'error'
    const response = await request('/__preview/app/exchange', { method: 'POST', form: { code, code_verifier: verifier } })
    if (response.status !== 204) return 'error'
    // Verify that the native cookie jar retained the ticket and that the server permits access.
    await synchronize(true)
    const phase = getWorkspace().phase
    return phase === 'ready' || phase === 'consent' ? 'done' : 'error'
  } catch {
    return 'error'
  } finally {
    inProgress = false
  }
}
