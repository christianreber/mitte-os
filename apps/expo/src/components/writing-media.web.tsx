import { lazy, Suspense, useEffect, useState } from 'react'

import type { PickedImage } from '@/data/attachments'
import type { Media } from '@/domain/writing-view'

import { Icon } from './icon'

const PdfPreview = lazy(() => import('./pdf-preview').then(module => ({ default: module.PdfPreview })))

export function WritingMedia({ media, file, remove, disabled }: {
  media: Media
  file?: PickedImage
  remove: () => void
  disabled: boolean
}) {
  const { name, kind, id } = media
  const [url, setUrl] = useState('')
  const blob = file?.localFile
  useEffect(() => {
    if (!blob || kind === 'bild') return
    const local = URL.createObjectURL(blob)
    const frame = requestAnimationFrame(() => setUrl(local))
    return () => {
      cancelAnimationFrame(frame)
      URL.revokeObjectURL(local)
    }
  }, [blob, kind])
  const source = file ? file.preview || url : '/api/bilder/' + id
  const title = name || 'Datei'
  return <>
    {source && (kind === 'bild' ? <img src={source} alt={title} draggable={false} />
      : kind === 'pdf' ? <Suspense fallback={title}><PdfPreview source={source} label={title} data={file?.inhalt} /></Suspense>
        : kind === 'video' ? <video src={source} controls playsInline preload="metadata" aria-label={title} />
          : <a href={source} download={title}>{title}</a>)}
    <button type="button" className="remove-media" aria-label={title + ' entfernen'} disabled={disabled}
      onMouseDown={event => event.preventDefault()} onClick={remove}><Icon name="close" size={14} /></button>
  </>
}
