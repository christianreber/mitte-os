import type { BotSession, BotStatus, Member, Profile } from './types.ts'

export const botStatusNames: Record<BotStatus, string> = {
  wartet: 'Wird gestartet …', arbeitet: 'Arbeitet …', rueckfrage: 'Wartet auf eure Antwort', pausiert: 'Pausiert',
  fertig: 'Fertig', fehler: 'Fehler', beendet: 'Liest nicht mehr mit'
}
export const isRunning = (session: BotSession) => session.aktiv && (session.status === 'wartet' || session.status === 'arbeitet')

/** Earlier posts of a blocked bot stay recognizable, so its name is delivered separately. */
export const isBotName = (name: string, members: Member[], profile: Pick<Profile, 'botnamen'>) =>
  !!profile.botnamen?.includes(name) || members.some(member => !!member.bot && member.name === name)

/** A session belongs to exactly one set of people. The service sorts their accounts. */
export function sessionsOfCircle(sessions: BotSession[] = [], accounts: number[]): BotSession[] {
  // Hermes on phones has no toSorted.
  const circle = [...accounts].sort((a, b) => a - b).join()
  return sessions.filter(session => session.kreis?.join() === circle)
}
export const sessionsOfDiscussion = (sessions: BotSession[] = [], id: string) =>
  sessions.filter(session => session.diskussion === id)

export type BotLink = { label: string; url: string }
export function sessionLinks({ adresse: address, links }: BotSession): BotLink[] {
  const several = links.length > 1
  return [{ label: 'Devin-Sitzung', url: address ?? '' },
    ...links.map((url, index) => ({ label: several ? `Pull Request ${index + 1}` : 'Pull Request', url }))]
    .filter(({ url }) => url.startsWith('https://'))
}

export function countPeople(members: string[], isBot: (name: string) => boolean): string {
  const bots = members.filter(isBot).length
  const people = `${members.length + 1 - bots} Personen`
  return bots ? `${people} und ${bots === 1 ? 'ein Bot' : `${bots} Bots`}` : people
}

type Place = { kind: 'discussion' } | { kind: 'chat'; members: string[] }
type NoticeInput = { text: string; bots: Member[]; ready?: number[]; place: Place }

/** The service understands the same forms, see apps/staging/bots.mjs. */
function isStop(text: string, name: string) {
  const command = text.trim().toLocaleLowerCase('de')
  const address = `@${name.toLocaleLowerCase('de')}`
  return command.startsWith(address) && /^\s+stopp?\s*[.!]?$/.test(command.slice(address.length))
}

/** Says before sending who receives the text. Names typed by hand count as well. */
export function transferNotice({ text, bots, ready, place }: NoticeInput): string {
  const lower = text.toLocaleLowerCase('de')
  const meant = bots.filter(bot => lower.includes(`@${bot.name.toLocaleLowerCase('de')}`) && !isStop(text, bot.name))
  if (!meant.length) return ''
  const names = meant.map(bot => bot.name).join(' und ')
  if (place.kind === 'chat' && place.members.length < 2) {
    return `${names} arbeitet nur in Gruppengesprächen und Diskussionen. Es geht nichts an Devin.`
  }
  if (ready && meant.every(bot => !ready.includes(bot.konto))) return `${names} ist noch nicht eingerichtet. Es wird nichts an Devin übertragen.`
  if (place.kind === 'discussion') {
    return 'Beim Senden gehen die ganze Diskussion mit allen Namen und alle neuen Beiträge an Devin, einen externen KI-Dienst. Die Antworten und den Link zur Sitzung sehen alle Mitglieder.'
  }
  return 'Beim Senden gehen der gesamte bisherige Verlauf dieses Gesprächs mit allen Namen und alle neuen Nachrichten an Devin, einen externen KI-Dienst.'
}
