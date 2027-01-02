import { attachmentText } from './attachments.ts'

type FileInfo = Parameters<typeof attachmentText>[0] & { position?: number }

// Only the live editor sees local media tokens. Saved drafts remain plain text
// with separate upload positions, so a reload cannot produce dead file links.
export function editingText(text: string, files: FileInfo[]) {
  if (!files.length) return text
  let result = '', from = 0
  for (const file of files.slice().sort((a, b) => (a.position ?? text.length) - (b.position ?? text.length))) {
    const at = file.position ?? text.length
    result += text.slice(from, at) + attachmentText(file)
    from = at
  }
  return result + text.slice(from)
}

export function splitFiles<T extends FileInfo>(source: string, files: T[]) {
  const images: T[] = []
  let from = 0, text = ''
  const found = files.map(file => {
    const token = attachmentText(file)
    return { file, token, at: source.indexOf(token) }
  }).filter(item => item.at >= 0)
  for (const { file, token, at } of found.sort((a, b) => a.at - b.at)) {
    text += source.slice(from, at)
    images.push(file.position === text.length ? file : { ...file, position: text.length })
    from = at + token.length
  }
  return { text: text + source.slice(from), images }
}
