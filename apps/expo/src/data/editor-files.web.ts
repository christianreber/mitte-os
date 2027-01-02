import { randomUUID } from 'expo-crypto'

import { attachmentFormat, fileProblem, fileSelection, selectionProblem } from '@/domain/attachments'

import type { PickedImage, PickResult } from './attachments'

async function readFile(file: File): Promise<PickedImage> {
  const format = attachmentFormat(file.name, file.type)
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = reader.onabort = reject
    reader.onload = () => resolve(String(reader.result).split(',')[1]!)
    reader.readAsDataURL(file)
  })
  return {
    id: randomUUID().replaceAll('-', '').slice(0, 16), format, inhalt: data, name: file.name,
    preview: format.startsWith('image/') ? 'data:' + format + ';base64,' + data : '',
    localFile: file.slice(0, file.size, format)
  }
}

/** Enforce the workspace's file limits before reading any large files into memory. The API checks their contents. */
export async function pickEditorFiles(inputFiles?: File[]): Promise<PickResult> {
  const files = inputFiles ?? await new Promise<File[]>(resolve => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.accept = fileSelection
    input.oncancel = () => resolve([])
    input.onchange = () => resolve(Array.from(input.files ?? []))
    input.click()
  })
  const error = selectionProblem(files) ?? files.map(file => fileProblem(attachmentFormat(file.name, file.type), file.size)).find(Boolean)
  if (error) return { images: [], error }
  return { images: await Promise.all(files.map(readFile)) }
}
