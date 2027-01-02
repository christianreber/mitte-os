import { useState } from 'react'

import { colors, radius } from '@/theme/tokens'

import type { RecordingProps } from './recording-player'

/** Same-origin media requests carry the session cookie and support HTTP range playback. */
export function RecordingPlayer({ source, label }: RecordingProps) {
  const [failed, setFailed] = useState('')
  const upload = source.startsWith('/api/bilder/')
  if (upload && failed === source) return <a style={{ color: colors.accent }} href={source} download={label}>{label} herunterladen</a>
  return <video style={{ display: 'block', backgroundColor: '#191817', aspectRatio: '16 / 9', maxWidth: '100%',
    borderRadius: upload ? radius.md : 0 }} width={upload ? 420 : '100%'} aria-label={label} controls playsInline
    preload={upload ? 'none' : 'metadata'} src={source} onError={() => setFailed(source)} />
}
