import { Pressable, StyleSheet, Text, View } from 'react-native'

import { useMembers, useSelection } from '@/data/workspace'
import { joinTarget, type Meeting } from '@/domain/events'
import { geist, morning, useMorning } from '@/theme/morning'
import { desktopLayout } from '@/theme/tokens'

import { Avatar } from './avatar'
import { MorningIcon } from './morning-icon'
import { openLink } from './open-link'
import { openServicePage } from './private-page'

export function PrivateBadge() {
  const { type } = useMorning()
  return (
    <View style={styles.privacy}>
      <MorningIcon name="lock" size={12} color={morning.muted} />
      <Text style={[styles.label, { fontSize: type.meta }]}>Privat</Text>
    </View>
  )
}

export function GuestStack({ accounts }: { accounts: number[] }) {
  const members = useMembers()
  const { compact } = useMorning()
  const size = compact ? desktopLayout.avatar : 30
  return (
    <View style={styles.stack}>
      {accounts.slice(0, 4).map(id => (
        <View key={id} style={styles.rim}>
          <Avatar morning name={members.find(member => member.konto === id)?.name ?? 'Ehemaliges Mitglied'} size={size} />
        </View>
      ))}
    </View>
  )
}

/** Recheck the window on press. The conference always opens in its authenticated browser session. */
export function JoinButton({ meeting, now, reload }: { meeting: Meeting; now: number; reload: () => void }) {
  const conference = useSelection(state => state.profile.konferenz)
  const { type, phone, target, compact } = useMorning()
  const smallTouch = phone && !compact
  if (!joinTarget(meeting, conference, now)) return null
  function enter() {
    const link = joinTarget(meeting, conference, Date.now())
    if (!link) return void reload()
    if (meeting.ort.art === 'livekit') openServicePage(`/os/konferenz/${meeting.id}`)
    else void openLink(link)
  }
  return (
    <Pressable role="button" accessibilityLabel="Videoanruf beitreten" onPress={enter}
      style={({ pressed }) => [styles.hit, { minHeight: target }, pressed && styles.pressed]}>
      <View style={[styles.pill, { minHeight: smallTouch ? 36 : desktopLayout.target }]}>
        {!smallTouch && <MorningIcon name="video" size={15} color={morning.white} />}
        <Text style={[styles.join, { fontSize: type.action }]}>Beitreten</Text>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  privacy: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 3, paddingHorizontal: 8,
    borderRadius: 16, backgroundColor: morning.sidebar, alignSelf: 'center' },
  label: { ...geist(), color: morning.muted },
  stack: { flexDirection: 'row', alignItems: 'center', paddingLeft: 7 },
  rim: { borderWidth: 1.5, borderColor: morning.background, borderRadius: 18, marginLeft: -7 },
  hit: { justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', backgroundColor: morning.accent, borderRadius: 22, gap: 6, paddingHorizontal: 14 },
  pressed: { opacity: 0.75 },
  join: { ...geist(525), color: morning.white }
})
