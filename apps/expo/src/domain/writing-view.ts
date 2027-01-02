import { insert, linkText, type Edit, type Selection } from './writing.ts'

export type Media = { name: string; kind: string; id: string }
type Part = {
  from: number; to: number; start: number; end: number
  content: string; tag: 'strong' | 'em' | 'code' | 'span'
  style?: string; href?: string; edge: number; media?: Media; atomic?: boolean
}

/** Like apps/web/writing-view.js, keep the exact Markdown as the source of truth.
 * A visible run knows its source offsets. Never reserialize an entire document,
 * load pasted URLs, or interpret user input as HTML. */
export function writingView(source: string, referenceTitle?: (href: string) => string | undefined, showFilenames = false) {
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
    const pattern = /!\[([^\]\n]*)\]\((bild|video|pdf|md):([a-f0-9]{16})\)|(?<![\\!])\[((?:\\.|[^\]\\\n])+)\]\(((?:\\.|[^\s()\\]|\([^\s()]*\))+)\)|(?<!\\)(\*{1,2}|_{1,2})(?!\s)([^*_\n]+?)(?<!\s)\6|\x60[^\x60\n]+\x60/g
    for (const match of line.matchAll(pattern)) {
      const [whole, name, kind, id, label, href, mark] = match
      const start = base + match.index, end = start + whole.length
      if (start < from) continue
      if (href && !linkText(label, href)) continue
      if (mark?.startsWith('_') && /\w/.test(line[match.index - 1] ?? '')) continue
      add(start)
      if (id) {
        add(end, 'span', 0, showFilenames ? name || 'Datei' : '\uFFFC')
        Object.assign(parts.at(-1)!, { media: { name, kind, id }, atomic: true })
      } else if (href) {
        const mention = label.startsWith('@') && href.startsWith('/os/')
        const title = mention && referenceTitle?.(href)
        const fallback = mention && !href.startsWith('/os/mitglieder/') ? label.slice(1) : label
        add(end, 'span', 1, title || fallback.replace(/\\(.)/g, '$1'), href)
        if (mention) parts.at(-1)!.atomic = true
      } else if (mark) add(end, mark.length === 2 ? 'strong' : 'em', mark.length)
      else add(end, 'code', 1)
    }
    if (block) { add(offset - 1); block = '' }
  }
  add(source.length)
  function original(pos: number, left = false) {
    const run = parts.find(p => p.end > pos)
    if (!run) return source.length
    if (run.atomic && pos > run.start) return left ? run.from : run.to
    return pos === run.start ? run.from : run.from + run.edge + pos - run.start
  }
  function display(pos: number) {
    const run = parts.find(p => p.to > pos)
    return run ? run.start + Math.max(0, Math.min(run.content.length, pos - run.from - run.edge)) : visible
  }
  const text = parts.map(p => p.content).join('')
  function edit(next: string, caret: number, previous?: number, mark?: string) {
    let a = 0, b = text.length, c = next.length
    while (a < b && a < caret && text[a] === next[a]) a++
    while (b > a && c > a && text[b - 1] === next[c - 1]) { b--; c-- }
    return replace({ start: a, end: b }, next.slice(a, c), previous, mark)
  }
  /** Type with bold or italic switched on. Markdown closes a run before a space,
   * so the next word joins the previous run instead of opening a second one. */
  function typeMarked(at: number, value: string, mark: string): Edit {
    const space = /[ \t]*$/.exec(source.slice(0, at))![0]
    const run = parts.find(p => p.to === at - space.length && /^(strong|em)$/.test(p.tag) && p.edge === mark.length)
    if (!run) return insert(source, { start: at, end: at }, mark + value + mark, mark.length + value.length)
    const inside = space + value
    return insert(source, { start: run.to - run.edge, end: at }, inside + source.slice(run.to - run.edge, run.to), inside.length)
  }
  // Paste already has exact visible offsets. Reuse the same Markdown boundary
  // handling as typing without guessing the replacement from repeated text.
  function replace({ start: a, end: b }: Selection, value: string, previous?: number, mark?: string) {
    const run = parts.find(p => !p.atomic && p.edge && a >= p.start && b <= p.end)
    const split = value.includes('\n')
    // Keep typing inside the selected placeholder until a space or a cursor move.
    const continuing = run && previous === run.to - run.edge && /^(strong|em)$/.test(run.tag) && /^\S/.test(value)
    if (run && !split && ((a < b && (value || a !== run.start || b !== run.end)) || continuing)) {
      const shift = run.from + run.edge - run.start
      return insert(source, { start: a + shift, end: b + shift }, value)
    }
    const range: Selection = { start: original(a, a < b), end: original(b) }
    if (mark && a === b && /^\S(?:.*\S)?$/.test(value)) return typeMarked(range.start, value, mark)
    if (!split && (a === b || run)) return insert(source, range, value)

    // Preserve both delimiters when a selection crosses a styled run.
    function edge(pos: number, before: boolean) {
      const part = parts.find(p => !p.atomic && p.edge && p.start < pos && pos < p.end)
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
  function insertMedia(at: number, tokens: string) {
    const pos = display(at)
    const part = parts.find(p => p.start < pos && pos < p.end && p.edge && !p.atomic)
    if (!part) return insert(source, { start: at, end: at }, tokens)
    // Close the enclosing style or link on the left and reopen it on the right.
    const line = replace({ start: pos, end: pos }, '\n')
    return insert(line.text, line.selection, tokens)
  }
  return { parts, text, original, display, edit, replace, insertMedia, styled: parts.some(p => p.atomic || p.edge || p.style || p.content === '•') }
}
