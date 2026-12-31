import { isBotName } from '@/domain/bots'

import { useWorkspace } from './workspace'

export function useBots() {
  const { data, profile } = useWorkspace()
  return {
    bots: data.konten.filter(member => !!member.bot && member.status === 'aktiv'),
    ready: profile.botsBereit,
    sessions: profile.botsitzungen,
    isBot: (name: string) => isBotName(name, data.konten, profile)
  }
}
