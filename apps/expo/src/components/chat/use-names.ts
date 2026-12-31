import { useWorkspace } from '@/data/workspace'

/** Names for reactions. The own account is always "Du". */
export function useNames(): (account: number) => string {
  const { data, profile } = useWorkspace()
  return account => account === profile.id ? 'Du'
    : data.konten.find(member => member.konto === account)?.name ?? 'Ehemaliges Mitglied'
}
