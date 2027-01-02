const megabyte = 1024 * 1024
const documents = new Map([
  ['text/markdown', 'md'], ['application/pdf', 'pdf'],
  ['video/mp4', 'video'], ['video/webm', 'video'], ['video/quicktime', 'video']
])
export const imageFormats = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']
export const fileSelection = [...imageFormats, ...documents.keys(), '.md', '.markdown'].join(',')
export const attachmentFormat = (name: string, type: string) =>
  /\.(?:md|markdown)$/i.test(name) ? 'text/markdown' : type === 'text/markdown' ? '' : type

export const base64Size = (data: string) =>
  data.length * 0.75 - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0)

export function fileProblem(format: string, bytes: number) {
  if (!documents.has(format) && !imageFormats.includes(format)) return 'Bitte wähle ein Bild, ein PDF, eine .md-Datei oder ein Video im Format MP4, MOV oder WebM.'
  if (bytes <= 0) return 'Diese Datei ist leer.'
  if (format === 'text/markdown' && bytes > megabyte) return 'Eine Markdown-Datei darf höchstens 1 MB groß sein.'
  if (bytes > 10 * megabyte) return 'Eine Datei darf höchstens 10 MB groß sein.'
}

export function selectionProblem(files: { size: number }[]) {
  if (files.length > 20 || files.reduce((total, file) => total + file.size, 0) > 25 * megabyte) {
    return 'Pro Beitrag sind höchstens 20 Dateien und insgesamt 25 MB möglich.'
  }
}

export function attachmentText(file: { format: string; name: string; id: string }) {
  const name = file.name.replace(/[[\]\\\r\n]/g, ' ').trim() || 'Datei'
  return '![' + name + '](' + (documents.get(file.format) ?? 'bild') + ':' + file.id + ')'
}
