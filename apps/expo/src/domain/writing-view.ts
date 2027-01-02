import { insert, linkText, type Selection } from './writing.ts'

type Part = {
  from: number; to: number; start: number; end: number
  content: string; tag: 'strong' | 'em' | 'code' | 'span'
  style?: string; href?: string; edge: number
}

/** Like apps/web/writing-view.js, keep the exact Markdown as the source of truth.
 * A visible run knows its source offsets. Never reserialize an entire document,
 * load pasted URLs, or interpret user input as HTML. */
export function writingView(source: string) {
  const parts: Part[] = []
  let from = 0, visible = 0, offset = 0, fence = ''
  let block = ''
  function add(to: number, tag: Part['tag'] = 'span', edge = 0, title?: string, href?: string) {
    if (to <= from) return
    const content = title ?? source.slice(from + edge, to - edge)
    const end = visible + content.length
    parts.push({ from, to, start: visible, end, content, tag, edge, href, style: href ? 'link' : block })
    visible = end
    from = to
  }
  for (const line of source.split('\n')) {
    const base = offset
    offset += line.length + 1
    const marker = /^ {0,3}(\x60{3,}|~{3,})/.exec(line)?.[1]
    if (fence) {
      if (marker?.startsWith(fence)) fence = ''
      continue
    }
    if (marker) { fence = marker; continue }
    if (/^(?: {4}|\t)/.test(line)) continue
    const heading = /^ {0,3}(#{1,6}|>) +(?=\S)/.exec(line)
    const bullet = /^( {0,3})[-*+] (?=\S)/.exec(line)
    if (heading) {
      add(base)
      block = heading[1] === '>' ? 'quote' : 'heading'
      add(base + heading[0].length, 'span', 0, '\u200b')
    } else if (bullet) {
      add(base + bullet[1].length)
      add(from + 1, 'span', 0, '•')
    }
    const pattern = /(?<![\\!])\[((?:\\.|[^\]\\\n])+)\]\(((?:\\.|[^\s()\\]|\([^\s()]*\))+)\)|(?<!\\)(\*{1,2}|_{1,2})(?!\s)([^*_\n]+?)(?<!\s)\3|\x60[^\x60\n]+\x60/g
    for (const match of line.matchAll(pattern)) {
      const [whole, label, href, mark] = match
      const start = base + match.index, end = start + whole.length
      if (start < from) continue
      if (href && !linkText(label, href)) continue
      if (mark?.startsWith('_') && /\w/.test(line[match.index - 1] ?? '')) continue
      add(start)
      if (href) add(end, 'span', 1, label, href)
      else if (mark) add(end, mark.length === 2 ? 'strong' : 'em', mark.length)
      else add(end, 'code', 1)
    }
    if (block) { add(offset - 1); block = '' }
  }
  add(source.length)
  function original(pos: number) {
    const run = parts.find(p => p.end > pos)
    if (!run) return source.length
    return pos === run.start ? run.from : run.from + run.edge + pos - run.start
  }
  function display(pos: number) {
    const run = parts.find(p => p.to > pos)
    return run ? run.start + Math.max(0, Math.min(run.content.length, pos - run.from - run.edge)) : visible
  }
  const text = parts.map(p => p.content).join('')
  function edit(next: string, caret: number, previous?: number) {
    let a = 0, b = text.length, c = next.length
    while (a < b && a < caret && text[a] === next[a]) a++
    while (b > a && c > a && text[b - 1] === next[c - 1]) { b--; c-- }
    return replace({ start: a, end: b }, next.slice(a, c), previous)
  }
  // Paste already has exact visible offsets. Reuse the same Markdown boundary
  // handling as typing without guessing the replacement from repeated text.
  function replace({ start: a, end: b }: Selection, value: string, previous?: number) {
    const run = parts.find(p => p.edge && a >= p.start && b <= p.end)
    const split = value.includes('\n')
    // Keep typing inside the selected placeholder until a space or a cursor move.
    const continuing = run && previous === run.to - run.edge && /^(strong|em)$/.test(run.tag) && /^\S/.test(value)
    if (run && !split && ((a < b && (value || a !== run.start || b !== run.end)) || continuing)) {
      const shift = run.from + run.edge - run.start
      return insert(source, { start: a + shift, end: b + shift }, value)
    }
    const range: Selection = { start: original(a), end: original(b) }
    if (!split && (a === b || run)) return insert(source, range, value)

    // Preserve both delimiters when a selection crosses a styled run.
    function edge(pos: number, before: boolean) {
      const part = parts.find(p => p.edge && p.start < pos && pos < p.end)
      if (!part) return ''
      if (before) range.start = part.from
      else range.end = part.to
      const rest = before ? part.content.slice(0, pos - part.start) : part.content.slice(pos - part.start)
      const core = rest.trim()
      if (!core) return rest
      const mark = source.slice(part.from, part.from + part.edge)
      return rest.replace(core, () => part.href ? linkText(core, part.href)! : mark + core + mark)
    }
    const left = edge(a, true) + value
    return insert(source, range, left + edge(b, false), left.length)
  }
  return { parts, text, original, display, edit, replace, styled: parts.some(p => p.edge || p.style || p.content === '•') }
}
