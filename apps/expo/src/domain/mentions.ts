export type Mention = { account: number; name: string; bot?: boolean }

/** Nothing that belongs to an address, a link or a word may precede the @. */
const openMention = /(?:^|[^\p{L}\p{N}_.+%/[-])@((?:[^\s@][^\n@]{0,79})?)$/u

/** The unfinished mention in front of the cursor. A name that was already picked is finished. */
export function mentionAt(text: string, cursor: number, picked: Mention[] = []): { start: number; query: string } | null {
  const query = openMention.exec(text.slice(0, cursor))?.[1]
  if (query === undefined || picked.some(({ name }) => query.startsWith(name))) return null
  return { start: cursor - query.length - 1, query }
}

const simplify = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('de')

/** Every typed word has to start a part of the name. The people of the conversation come first. */
export function suggestMembers(query: string, members: Mention[], present: string[], limit = 6): Mention[] {
  const words = simplify(query).split(/\s+/).filter(Boolean)
  const place = ({ name }: Mention) => (present.includes(name) ? 0 : 1)
  return members
    .filter(({ name }) => {
      const parts = simplify(name).split(/[\s-]+/)
      return words.every(word => parts.some(part => part.startsWith(word)))
    })
    .sort((a, b) => place(a) - place(b) || a.name.localeCompare(b.name, 'de'))
    .slice(0, limit)
}

export function insertMention(text: string, cursor: number, start: number, name: string): { text: string; cursor: number } {
  const rest = text.slice(cursor)
  const before = `${text.slice(0, start)}@${name}${/^\s/.test(rest) ? '' : ' '}`
  return { text: before + rest, cursor: before.length + (/^\s/.test(rest) ? 1 : 0) }
}

const escapePattern = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const escapeMarkdown = (text: string) => text.replace(/[\\[\]*_`~<&]/g, '\\$&')

/** The field shows plain names. The saved message contains the link that the other apps use as well. */
export function linkMentions(text: string, picked: Mention[]): string {
  if (!picked.length) return text
  const accounts = new Map(picked.map(({ name, account }) => [name, account]))
  const names = [...accounts.keys()].sort((a, b) => b.length - a.length).map(escapePattern).join('|')
  return text.replace(new RegExp(`@(${names})(?![\\p{L}\\p{N}_])`, 'gu'), (_, name: string) =>
    `[@${escapeMarkdown(name)}](/os/mitglieder/${accounts.get(name)})`)
}
