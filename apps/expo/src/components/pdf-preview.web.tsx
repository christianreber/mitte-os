import { toByteArray } from 'base64-js'
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { useEffect, useRef, useState } from 'react'

import { colors, radius, spacing, useDensity } from '@/theme/tokens'

import { Button, IconButton } from './button'
import type { PdfPreviewProps } from './pdf-preview'
import { T } from './text'

// Use the same self-hosted viewer and limits as the classic workspace. Never
// embed an uploaded document or activate its forms, scripts or external links.
const viewer = '/os/pdf.js'
const automaticLimit = 1024 * 1024

export function PdfPreview(props: PdfPreviewProps) {
  return <Preview key={props.source} {...props} />
}

function Preview({ source, label, data }: PdfPreviewProps) {
  const box = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const { type } = useDensity()
  const [document, setDocument] = useState<PDFDocumentProxy>()
  const [page, setPage] = useState(1)
  const [shown, setShown] = useState(0)
  const [status, setStatus] = useState<'auto' | 'deferred' | 'requested' | 'error'>('auto')

  useEffect(() => {
    if (status === 'error' || status === 'deferred') return
    const controller = new AbortController()
    const { signal } = controller
    let job: PDFDocumentLoadingTask | undefined

    async function read(method: 'HEAD' | 'GET') {
      const result = await fetch(source, { method, signal, mode: 'same-origin', redirect: 'error' })
      if (!result.ok || result.headers.get('Content-Type')?.split(';')[0] !== 'application/pdf') throw new Error()
      return result
    }
    async function load() {
      if (!data && status === 'auto') {
        const size = Number((await read('HEAD')).headers.get('Content-Length'))
        if (!size || size > automaticLimit) return setStatus('deferred')
      }
      const [pdf, bytes]: [typeof import('pdfjs-dist'), Uint8Array | ArrayBuffer] = await Promise.all([
        import(/* @metro-ignore */ viewer),
        data ? toByteArray(data) : read('GET').then(response => response.arrayBuffer())
      ])
      if (signal.aborted) return
      pdf.GlobalWorkerOptions.workerSrc = '/os/pdf.worker.js'
      job = pdf.getDocument({ data: bytes, enableXfa: false, useWasm: false, maxImageSize: 25000000, canvasMaxAreaInBytes: 32000000 })
      const loaded = await job.promise
      if (!signal.aborted) setDocument(loaded)
    }
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      observer.disconnect()
      void load().catch(() => { if (!signal.aborted) setStatus('error') })
    })
    observer.observe(box.current!)
    return () => {
      observer.disconnect()
      controller.abort()
      void job?.destroy()
    }
  }, [source, data, status])

  useEffect(() => {
    if (!document) return
    let current = true
    let drawing: RenderTask | undefined
    async function draw(file: PDFDocumentProxy) {
      const sheet = await file.getPage(page)
      if (!current || !canvas.current) return
      const { width, height } = sheet.getViewport({ scale: 1 })
      const viewport = sheet.getViewport({ scale: Math.min(960 / width, 1280 / height) })
      canvas.current.width = Math.ceil(viewport.width)
      canvas.current.height = Math.ceil(viewport.height)
      drawing = sheet.render({ canvas: canvas.current, viewport })
      await drawing.promise
      sheet.cleanup()
      if (current) setShown(page)
    }
    void draw(document).catch(() => { if (current) setStatus('error') })
    return () => {
      current = false
      drawing?.cancel()
    }
  }, [document, page])

  const loading = status !== 'error' && status !== 'deferred' && shown !== page
  return (
    <figure ref={box} style={{ margin: 0, width: 360, maxWidth: '100%', minWidth: 0, overflow: 'hidden',
      borderRadius: radius.md, background: colors.card, border: '1px solid ' + colors.line }}>
      <canvas hidden={!shown || status === 'error'} role="img" aria-label={label + ' · Seite ' + shown} ref={canvas}
        style={{ width: '100%', verticalAlign: 'top', maxHeight: 'var(--pdf-height, 420px)', objectFit: 'contain' }} />
      <figcaption style={{ display: 'flex', alignItems: 'center', gap: spacing.xs, padding: spacing.sm }}>
        <a download={label} href={source} title={label + ' herunterladen'} style={{ flex: 1, color: colors.text,
          fontFamily: type.small.fontFamily, fontSize: type.small.fontSize, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</a>
        {status === 'error' && <T muted variant="small">Keine Vorschau</T>}
        {status === 'deferred' && <Button variant="plain" label="Vorschau laden" onPress={() => setStatus('requested')} />}
        {loading && <T role="status" muted variant="small">Wird geladen …</T>}
        {document && document.numPages > 1 && status !== 'error' && <>
          <span style={{ display: 'flex', transform: 'rotate(180deg)' }}>
            <IconButton label="Vorherige Seite" icon="next" disabled={page === 1 || loading} onPress={() => setPage(page - 1)} />
          </span>
          <T variant="small" muted>{page} / {document.numPages}</T>
          <IconButton label="Nächste Seite" icon="next" disabled={page === document.numPages || loading}
            onPress={() => setPage(page + 1)} />
        </>}
      </figcaption>
    </figure>
  )
}
