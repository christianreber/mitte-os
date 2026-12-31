import type { Discussion, Member } from './types.ts'

/**
 * Karma is the sum of the points on one's own posts and from merged pull requests.
 * One's own vote does not count. The previous web app (`apps/web/mitte.js`) and the
 * MCP server (`apps/mcp/presentation.mjs`) calculate it the same way.
 */
export function karmaByName(discussions: Discussion[], members: Member[]): Map<string, number> {
  const karma = new Map<string, number>()
  const add = (name: string, points: number) => karma.set(name, (karma.get(name) ?? 0) + points)
  for (const discussion of discussions) {
    for (const post of [discussion, ...discussion.beitraege]) {
      const others = (names: string[] = []) => names.filter(name => name !== post.person).length
      add(post.person, (post.anzahl ?? 0) + others(post.zustimmung) - others(post.ablehnung))
    }
  }
  for (const { name, prKarma } of members) if (prKarma) add(name, prKarma.punkte)
  return karma
}

/** Only the sum is delivered, so links from private conversations stay with the people involved. */
export function pullRequestShare({ prKarma }: Member): string {
  if (!prKarma) return ''
  return `davon ${prKarma.punkte} aus ${prKarma.anzahl === 1 ? 'einem gemergten Pull Request' : `${prKarma.anzahl} gemergten Pull Requests`}`
}
