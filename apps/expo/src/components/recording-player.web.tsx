import type { RecordingProps } from './recording-player'

/** Same-origin media requests carry the session cookie and support HTTP range playback. */
export function RecordingPlayer({ source, label }: RecordingProps) {
  return <video style={{ display: 'block', backgroundColor: '#191817', aspectRatio: '16 / 9' }} width="100%" aria-label={label} controls playsInline preload="metadata" src={source} />
}
