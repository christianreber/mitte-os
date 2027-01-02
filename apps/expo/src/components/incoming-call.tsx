import { useEffect, useRef, useState } from 'react'
import { View } from 'react-native'

import { isDesktop } from '@/data/browser-notices'
import { request } from '@/data/http'
import { listen, type Call } from '@/data/incoming-calls'
import { startCall } from '@/data/start-call'
import { morning } from '@/theme/morning'

import { Avatar } from './avatar'
import { Button } from './button'
import { showError } from './notice'
import { T } from './text'

// Only one tab sounds. Browsers can suspend audio until the user first interacts.
function ring() {
  let audio: AudioContext | undefined
  let release: () => void
  const stopped = new Promise<void>(resolve => { release = resolve })
  try {
    const context = audio = new AudioContext()
    function play() {
      if (context.state !== 'running') return
      for (let offset = 0; offset < 45; offset += 3) {
        const start = context.currentTime + offset
        const tone = context.createOscillator()
        const volume = context.createGain()
        tone.frequency.value = 660
        volume.gain.setValueAtTime(0, start)
        volume.gain.linearRampToValueAtTime(0.08, start + 0.02)
        volume.gain.linearRampToValueAtTime(0, start + 0.65)
        tone.connect(volume).connect(context.destination)
        tone.start(start)
        tone.stop(start + 0.65)
      }
      return stopped
    }
    void context.resume().then(() => navigator.locks
      ? navigator.locks.request('mitte-klingelton', { ifAvailable: true }, lock => lock ? play() : undefined)
      : play()).catch(() => {})
  } catch { /* The visible alert remains available without audio. */ }
  return () => { release(); void audio?.close().catch(() => {}) }
}

export function IncomingCall({ account }: { account: number }) {
  const [call, setCall] = useState<Call | null>(null)
  const listener = useRef<ReturnType<typeof listen>>(null)
  useEffect(() => {
    const subscription = listener.current = listen(account, setCall)
    return () => {
      listener.current = null
      subscription.stop()
    }
  }, [account])
  return call && <CallCard key={call.id + !!call.missed} account={account} call={call}
    dismiss={() => listener.current?.dismiss(call.id)} />
}

function CallCard({ account, call, dismiss }: { account: number; call: Call; dismiss: () => void }) {
  const panel = useRef<HTMLDivElement>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    panel.current?.showPopover?.()
    if (call.missed) return
    document.body.dataset.anruf = call.id
    const stop = ring()
    return () => {
      delete document.body.dataset.anruf
      stop()
    }
  }, [call])

  async function decline() {
    setPending(true)
    try {
      const result = await request('/api/anrufe/' + call.id + '/beenden', { account, method: 'POST' })
      if (!result.ok) throw new Error()
      dismiss()
    } catch { setError('Der Anruf konnte nicht abgelehnt werden.') }
    finally { setPending(false) }
  }
  function answer() {
    const tab = window.open('/os/konferenz/' + call.id + '#direkt')
    if (!tab && !isDesktop) return setError('Bitte erlaube MITTE im Browser, neue Tabs zu öffnen.')
    if (tab) tab.opener = null
    dismiss()
  }
  function returnCall() {
    dismiss()
    void startCall(account, call.von).then(message => { if (message) showError(message) })
  }
  const status = call.missed ? 'Verpasster Anruf' : 'ruft dich an'
  return <div ref={panel} popover="manual" role="alertdialog" aria-label={call.name + ' · ' + status}
    style={{ position: 'fixed', inset: 'max(16px, env(safe-area-inset-top)) 16px auto auto', margin: 0,
      width: 'min(320px, 100vw - 32px)', boxSizing: 'border-box', padding: 18, borderRadius: 18,
      background: morning.card, border: '1px solid ' + morning.line, boxShadow: '0 12px 38px #29201824', zIndex: 100 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Avatar name={call.name} size={40} />
      <View style={{ flex: 1 }}>
        <T variant="label">{call.name}</T>
        <T muted>{status}</T>
      </View>
    </View>
    {!!error && <T role="alert">{error}</T>}
    <View style={{ flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
      <Button variant="secondary" label={call.missed ? 'Schließen' : 'Ablehnen'} busy={pending} onPress={call.missed ? dismiss : decline} />
      <Button icon="phone" label={call.missed ? 'Zurückrufen' : 'Annehmen'} disabled={pending} onPress={call.missed ? returnCall : answer} />
    </View>
  </div>
}
