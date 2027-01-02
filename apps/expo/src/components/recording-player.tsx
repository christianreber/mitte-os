import { useEvent } from 'expo'
import { useIsFocused } from 'expo-router'
import { useVideoPlayer, VideoView } from 'expo-video'
import { useEffect, useState } from 'react'
import { Platform } from 'react-native'

import { webUrl } from '@/data/config'
import { isPlaybackPath } from '@/domain/playback'

import { Button } from './button'
import { openServicePage } from './private-page'
import { T } from './text'

export type RecordingProps = { source: `/api/termine/${string}/aufnahme/${string}.mp4` | `/api/bilder/${string}`; label: string }

export function RecordingPlayer(props: RecordingProps) {
  if (!isPlaybackPath(props.source)) return <T muted>Das Video ist nicht verfügbar.</T>
  // Android's media client has a separate cookie jar. Never export the HttpOnly cookie to JS.
  if (Platform.OS !== 'ios') return <BrowserPlayer {...props} />
  return <InlinePlayer key={props.source} {...props} />
}

function InlinePlayer(props: RecordingProps) {
  const [attempt, setAttempt] = useState(0)
  const play = () => setAttempt(current => current + 1)
  // Don't preload every introduction, or start a recording before the user asks for it.
  if (!attempt) return <Button label="Video abspielen" accessibilityLabel={props.label + ' abspielen'} icon="video" onPress={play} />
  return <Playback key={attempt} {...props} retry={play} />
}

function Playback({ source, label, retry }: RecordingProps & { retry: () => void }) {
  const focused = useIsFocused()
  const player = useVideoPlayer({ uri: webUrl(source), contentType: 'progressive', useCaching: false }, video => {
    video.allowsExternalPlayback = false
    video.staysActiveInBackground = false
    video.play()
  })
  const { status } = useEvent(player, 'statusChange', { status: player.status })
  useEffect(() => {
    if (!focused) player.pause()
  }, [focused, player])
  if (status === 'error') return (
    <>
      <T role="alert">Das Video konnte nicht abgespielt werden.</T>
      <Button label="Erneut versuchen" onPress={retry} />
      <BrowserPlayer source={source} label={label} />
    </>
  )
  return (
    <VideoView player={player} accessibilityLabel={label} nativeControls contentFit="contain"
      allowsPictureInPicture={false} style={{ width: '100%', aspectRatio: 16 / 9, backgroundColor: '#191817' }} />
  )
}

function BrowserPlayer({ source, label }: RecordingProps) {
  return (
    <>
      <Button label="Video im Browser öffnen" accessibilityLabel={label + ' im Browser öffnen'} icon="video" onPress={() => openServicePage(source)} />
      <T muted variant="small">Für die Wiedergabe musst du im Browser angemeldet sein.</T>
    </>
  )
}
