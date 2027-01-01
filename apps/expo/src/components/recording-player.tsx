import { Button } from './button'
import { openServicePage } from './private-page'
import { T } from './text'

export type RecordingProps = { source: `/api/termine/${string}/aufnahme/${string}.mp4` | `/api/bilder/${string}`; label: string }

export function RecordingPlayer({ source, label }: RecordingProps) {
  return (
    <>
      <Button label="Video im Browser öffnen" accessibilityLabel={label + ' im Browser öffnen'} icon="video" onPress={() => openServicePage(source)} />
      <T muted variant="small">Für die Wiedergabe musst du im Browser angemeldet sein.</T>
    </>
  )
}
