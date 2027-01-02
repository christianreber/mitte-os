export type Selection = { start: number; end: number }
export type Format = 'bold' | 'italic' | 'list'
export type Edit = { text: string; selection: Selection }

export function insert(text: string, range: Selection, value: string, from = value.length, to = from): Edit {
  const { start, end } = range
  return { text: text.slice(0, start) + value + text.slice(end), selection: { start: start + from, end: start + to } }
}

export function linkText(label: string, url: string) {
  const address = url.trim()
  if (!/^(?:https?:\/\/[^/]|mailto:[^@]+@.|\/os\/.|#.)/i.test(address) || /[\s<>\\]/.test(address)) return
  if (/^https?:/i.test(address)) {
    try { new URL(address) } catch { return }
  }
  const title = (label.trim() || address).replace(/[\r\n]/g, ' ').replace(/[\\[\]]/g, '\\$&')
  return '[' + title + '](' + address.replaceAll('(', '%28').replaceAll(')', '%29') + ')'
}

const list = /^( {0,3})([-*+]|\d+[.)]) (.*)$/

export function newLine(text: string, range: Selection) {
  const line = text.slice(0, range.start).split('\n').pop()!
  const match = list.exec(line)
  if (!match) return insert(text, range, '\n')
  if (!match[3]) return insert(text, { ...range, start: range.start - line.length }, '')
  const marker = match[2]
  return insert(text, range, '\n' + match[1] + (marker.length === 1 ? marker : String(parseInt(marker, 10) + 1) + marker.at(-1)) + ' ')
}

/** Keep whitespace and structural markers outside inline Markdown. Reselect the
 * entire change so a repeated action removes formatting instead of nesting it. */
export function format(text: string, range: Selection, kind: Format) {
  const { start, end } = range
  const value = text.slice(start, end) || 'Text'
  const mark = kind === 'bold' ? '**' : '*'
  if (kind !== 'list' && start < end && text.slice(0, start).endsWith(mark) && text.slice(end).startsWith(mark)
      && (mark.length === 2 || (text[start - 2] !== '*' && text[end + 1] !== '*'))) {
    return insert(text, { start: start - mark.length, end: end + mark.length }, value, 0, value.length)
  }
  const lines = value.split('\n')
  const middle = start > 0 && text[start - 1] !== '\n'
  const allListed = lines.every(line => !line.trim() || list.test(line))
  const result = lines.map((line, i) => {
    if (!line.trim()) return line
    if (kind === 'list') {
      if (allListed) return line.replace(list, '$1$3')
      return list.test(line) ? line : (i === 0 && middle ? '\n- ' : '- ') + line
    }
    const prefix = i === 0 && middle ? '' : line.match(/^\s*(?:>\s*)*(?:(?:\d+[.)]|[-+*]|#{1,6})\s+)?/)![0]
    const core = line.slice(prefix.length).trim()
    if (!core) return line
    const remove = core.length > 2 * mark.length && core.startsWith(mark) && core.endsWith(mark)
      && (mark.length === 2 || !core.startsWith('**') || core.startsWith('***'))
    const next = remove ? core.slice(mark.length, -mark.length) : mark + core + mark
    return prefix + line.slice(prefix.length).replace(core, () => next)
  }).join('\n')
  const placeholder = result.indexOf('Text')
  return start === end
    ? insert(text, range, result, placeholder, placeholder + 4)
    : insert(text, range, result, 0, result.length)
}

// A picked file is uploaded on submit. Move its insertion point with text edits.
export function movePosition(before: string, after: string, position: number) {
  if (before.slice(0, position) === after.slice(0, position)) return position
  let oldEnd = before.length, newEnd = after.length
  while (oldEnd && newEnd && before[oldEnd - 1] === after[newEnd - 1]) { oldEnd--; newEnd-- }
  return newEnd + Math.max(position - oldEnd, 0)
}
