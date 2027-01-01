import type { Message, Profile, WorkspaceData } from './types.ts'

export type Conversation = {
  /** URL segment, for example `member-Kim%20Beispiel` or `group-<id>`. */
  slug: string
  name: string
  members: string[]
  /** First message of a group. Its read state is stored under this id. */
  groupStart?: string
  /** Received messages, only counted for groups. */
  received: number
  messages: Message[]
  unread: Message[]
}

export const directSlug = (name: string) => `member-${name}`
const groupSlug = (id: string) => `group-${id}`

function joinNames(names: string[]): string {
  if (names.length < 2) return names.join('')
  return `${names.slice(0, -1).join(', ')} und ${names.at(-1)}`
}

export const groupName = (members: string[]) =>
  members.length <= 3 ? joinNames(members) : `${members.slice(0, 2).join(', ')} und ${members.length - 2} weitere`

/** A conversation belongs to exactly one set of people, whoever wrote first. */
export function buildConversations(
  profile: Pick<Profile, 'name' | 'persoenlich'>,
  messages: Message[],
  memberNames: string[]
): Conversation[] {
  const me = profile.name
  const rooms = new Map<string, Conversation>()
  for (const name of memberNames) {
    if (name === me) continue
    rooms.set(JSON.stringify([name]), {
      slug: directSlug(name), name, members: [name], received: 0, messages: [], unread: []
    })
  }
  for (const message of messages) {
    const group = Array.isArray(message.an)
    const everyone = [message.von, ...(Array.isArray(message.an) ? message.an : [message.an])]
    if (!everyone.includes(me)) continue
    const members = everyone.filter(name => name !== me).sort()
    const key = JSON.stringify(members)
    if (group && !rooms.has(key)) {
      rooms.set(key, {
        slug: groupSlug(message.id), name: groupName(members), members, groupStart: message.id,
        received: 0, messages: [], unread: []
      })
    }
    const room = rooms.get(key)
    if (!room) continue
    room.messages.push(message)
    if (message.von === me) continue
    if (group) room.received++
    const read = room.groupStart
      ? room.received <= (profile.persoenlich?.gruppen?.[room.groupStart] ?? 0)
      : message.gelesen.includes(me)
    if (!read) room.unread.push(message)
  }
  return [...rooms.values()]
}

// Share derived rooms across the sidebar, list and active conversation without
// retaining previous sessions. A fresh message array owns its own cache entry.
export function selectConversations() {
  type Inputs = Pick<WorkspaceData, 'konten' | 'nachrichten'>
  type Result = { account: number; name: string; members: Inputs['konten']; groups?: Record<string, number>; rooms: Conversation[] }
  const cache = new WeakMap<Message[], Result>()
  return (profile: Profile, data: Inputs) => {
    const old = cache.get(data.nachrichten)
    const groups = profile.persoenlich?.gruppen
    if (old && old.account === profile.id && old.name === profile.name && old.members === data.konten &&
      (old.groups === groups || JSON.stringify(old.groups) === JSON.stringify(groups))) {
      return old.rooms
    }
    const names = data.konten.filter(member => member.status === 'aktiv').map(member => member.name)
    const rooms = buildConversations(profile, data.nachrichten, names)
    cache.set(data.nachrichten, { account: profile.id, name: profile.name, members: data.konten, groups, rooms })
    return rooms
  }
}

/** Two groups started at the same time share one room, so any of its messages may be linked. */
export function findConversation(rooms: Conversation[], slug: string): Conversation | undefined {
  const direct = rooms.find(room => room.slug === slug)
  if (direct || !slug.startsWith('group-')) return direct
  const id = slug.slice('group-'.length)
  return rooms.find(room => room.groupStart && room.messages.some(message => message.id === id))
}

export function listConversations(rooms: Conversation[]): { active: Conversation[]; idle: Conversation[] } {
  const latest = (room: Conversation) => room.messages.at(-1)?.zeit ?? 0
  return {
    active: rooms.filter(room => room.messages.length).sort((a, b) => latest(b) - latest(a)),
    idle: rooms.filter(room => !room.messages.length).sort((a, b) => a.name.localeCompare(b.name, 'de'))
  }
}

/** A new group has no address yet. Its slug lists the accounts, for example `circle-2-3`. */
function draftGroup(slug: string, names: (account: number) => string | undefined): Conversation | undefined {
  if (!/^circle-\d+(-\d+)+$/.test(slug)) return
  const members = slug.split('-').slice(1).map(account => names(Number(account)))
  if (members.some(name => !name)) return
  const sorted = (members as string[]).sort()
  return { slug, name: groupName(sorted), members: sorted, received: 0, messages: [], unread: [] }
}

export function resolveConversation(rooms: Conversation[], slug: string, accounts: WorkspaceData['konten']) {
  if (!slug.startsWith('circle-')) return findConversation(rooms, slug)
  const planned = draftGroup(slug, account => accounts.find(member => member.konto === account && member.status === 'aktiv')?.name)
  if (!planned) return undefined
  const key = planned.members.join('\n')
  return rooms.find(entry => entry.members.length > 1 && entry.members.join('\n') === key) ?? planned
}
