import MarkdownIt from 'markdown-it'

type Token = ReturnType<InstanceType<typeof MarkdownIt>['parse']>[number]

const markdown = new MarkdownIt({ html: false, breaks: true, linkify: true })
const links = markdown.linkify
links.set({ fuzzyLink: true })
links.tlds(['app', 'berlin', 'cloud', 'dev', 'digital', 'network', 'online', 'social', 'tech', 'tools', 'xyz'], true)
const normalize = links.normalize.bind(links)
links.normalize = match => {
  if (!match.schema) match.url = `https://${match.url}`
  else normalize(match)
}

const attachmentPattern = /^(bild|pdf|video|md):([a-f0-9]{16})$/
const allowed = /^(https?:\/\/|mailto:|\/os\/|#)/i
markdown.validateLink = url => allowed.test(url) || attachmentPattern.test(url)

export type AttachmentKind = 'image' | 'pdf' | 'video' | 'markdown'
const attachmentKinds: Record<string, AttachmentKind> = { bild: 'image', pdf: 'pdf', video: 'video', md: 'markdown' }

export type Inline =
  | { type: 'text'; text: string }
  | { type: 'code'; text: string }
  | { type: 'break' }
  | { type: 'strong'; children: Inline[] }
  | { type: 'em'; children: Inline[] }
  | { type: 'strike'; children: Inline[] }
  | { type: 'link'; href: string; mention: boolean; children: Inline[] }
  | { type: 'attachment'; kind: AttachmentKind; id: string; name: string }

export type Block =
  | { type: 'paragraph'; children: Inline[] }
  | { type: 'heading'; level: number; children: Inline[] }
  | { type: 'code'; text: string }
  | { type: 'quote'; children: Block[] }
  | { type: 'list'; start: number | null; items: Block[][] }
  | { type: 'table'; rows: { header: boolean; cells: Inline[][] }[] }
  | { type: 'rule' }
  | { type: 'attachment'; kind: AttachmentKind; id: string; name: string }

const wrappers: Record<string, 'strong' | 'em' | 'strike'> = { strong_open: 'strong', em_open: 'em', s_open: 'strike' }

function readInline(tokens: Token[]): Inline[] {
  const root: Inline[] = []
  const stack: Inline[][] = [root]
  for (const token of tokens) {
    const target = stack.at(-1)!
    const wrapper = wrappers[token.type]
    if (wrapper) {
      const children: Inline[] = []
      target.push({ type: wrapper, children })
      stack.push(children)
    } else if (token.type === 'link_open') {
      const children: Inline[] = []
      target.push({ type: 'link', href: String(token.attrGet('href') ?? ''), mention: false, children })
      stack.push(children)
    } else if (token.type.endsWith('_close')) {
      if (stack.length > 1) stack.pop()
      const last = stack.at(-1)!.at(-1)
      // An @ at the start of the link text marks a mention or a page reference.
      if (token.type === 'link_close' && last?.type === 'link') {
        last.mention = plainInline(last.children).startsWith('@') && last.href.startsWith('/os/')
      }
    } else if (token.type === 'softbreak' || token.type === 'hardbreak') {
      target.push({ type: 'break' })
    } else if (token.type === 'image') {
      const source = String(token.attrGet('src') ?? '')
      const [, kind, id] = attachmentPattern.exec(source) ?? []
      const name = token.content || 'Bild'
      // Images from other websites are only loaded after someone opens the link.
      if (kind && id) target.push({ type: 'attachment', kind: attachmentKinds[kind]!, id, name })
      else target.push({ type: 'link', href: source, mention: false, children: [{ type: 'text', text: name }] })
    } else if (token.type === 'code_inline') {
      target.push({ type: 'code', text: token.content })
    } else if (token.content) {
      target.push({ type: 'text', text: token.content })
    }
  }
  return root
}

/** Attachments leave their paragraph, because native text cannot contain blocks. */
function splitParagraph(children: Inline[]): Block[] {
  const blocks: Block[] = []
  let text: Inline[] = []
  const flush = () => {
    while (text[0]?.type === 'break') text.shift()
    while (text.at(-1)?.type === 'break') text.pop()
    if (text.length) blocks.push({ type: 'paragraph', children: text })
    text = []
  }
  for (const child of children) {
    if (child.type !== 'attachment') text.push(child)
    else {
      flush()
      blocks.push(child)
    }
  }
  flush()
  return blocks
}

export function parseMarkdown(content: string): Block[] {
  const tokens = markdown.parse(content, {})
  let position = 0
  function readUntil(end?: string): Block[] {
    const blocks: Block[] = []
    while (position < tokens.length) {
      const token = tokens[position++]!
      if (token.type === end) break
      if (token.type === 'paragraph_open' || token.type === 'heading_open') {
        const children = readInline(tokens[position]?.children ?? [])
        position += 2
        if (token.type === 'heading_open') blocks.push({ type: 'heading', level: Number(token.tag.slice(1)), children })
        else blocks.push(...splitParagraph(children))
      } else if (token.type === 'fence' || token.type === 'code_block') {
        blocks.push({ type: 'code', text: token.content.replace(/\n$/, '') })
      } else if (token.type === 'hr') {
        blocks.push({ type: 'rule' })
      } else if (token.type === 'blockquote_open') {
        blocks.push({ type: 'quote', children: readUntil('blockquote_close') })
      } else if (token.type === 'bullet_list_open' || token.type === 'ordered_list_open') {
        const ordered = token.type === 'ordered_list_open'
        const items: Block[][] = []
        while (tokens[position]?.type === 'list_item_open') {
          position++
          items.push(readUntil('list_item_close'))
        }
        position++
        blocks.push({ type: 'list', start: ordered ? Number(token.attrGet('start') ?? 1) : null, items })
      } else if (token.type === 'table_open') {
        blocks.push(readTable())
      }
    }
    return blocks
  }
  function readTable(): Block {
    const rows: { header: boolean; cells: Inline[][] }[] = []
    while (position < tokens.length) {
      const token = tokens[position++]!
      if (token.type === 'table_close') break
      if (token.type === 'tr_open') rows.push({ header: false, cells: [] })
      if (token.type === 'th_open') rows.at(-1)!.header = true
      if (token.type === 'inline') rows.at(-1)!.cells.push(readInline(token.children ?? []))
    }
    return { type: 'table', rows }
  }
  return readUntil()
}

const attachmentNames: Record<AttachmentKind, string> = { image: 'Bild', pdf: 'PDF', video: 'Video', markdown: 'Markdown' }

function plainInline(children: Inline[], lineBreak = ' '): string {
  return children.map(child => {
    if (child.type === 'text' || child.type === 'code') return child.text
    if (child.type === 'break') return lineBreak
    if (child.type === 'attachment') return attachmentText(child.kind, child.name)
    return plainInline(child.children, lineBreak)
  }).join('')
}

/** Documents keep their readable name, images and videos only show their kind. */
const attachmentText = (kind: AttachmentKind, name: string) =>
  kind === 'pdf' || kind === 'markdown' ? name : attachmentNames[kind]

function readableBlocks(content: string, lineBreak: string): string[] {
  const read = (blocks: Block[]): string[] => blocks.flatMap(block => {
    if (block.type === 'paragraph' || block.type === 'heading') return [plainInline(block.children, lineBreak)]
    if (block.type === 'code') return [block.text]
    if (block.type === 'quote') return read(block.children)
    if (block.type === 'list') return block.items.flatMap(read)
    if (block.type === 'table') return block.rows.flatMap(row => row.cells.map(cell => plainInline(cell)))
    if (block.type === 'attachment') return [attachmentText(block.kind, block.name)]
    return []
  })
  return read(parseMarkdown(content)).filter(Boolean)
}

/** One line of plain text for lists, quotes and notifications. */
export const plainText = (content: string) => readableBlocks(content, ' ').join(' ').replace(/\s+/g, ' ').trim()

/** Text for the clipboard. Paragraphs stay, Markdown signs and link targets do not. */
export const readableText = (content: string) => readableBlocks(content, '\n').join('\n\n').trim()
