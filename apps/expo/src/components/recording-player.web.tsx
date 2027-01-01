import type { RecordingProps } from './recording-player'

/** Same-origin media requests carry the session cookie and support HTTP range playback. */
export function RecordingPlayer({ source, label }: RecordingProps) {
  return <video width="100%" aria-label={label} controls playsInline preload="metadata" src={source} />
}
