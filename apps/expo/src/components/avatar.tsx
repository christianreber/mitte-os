import { StyleSheet, View } from 'react-native'

import { attachmentUrl } from '@/data/config'
import { useMembers } from '@/data/workspace'
import { colors } from '@/theme/tokens'

import { Photo } from './photo'
import { T } from './text'

const tints = [colors.accentSoft, colors.warningSoft, colors.avatarBlue, colors.avatarLilac, colors.avatarGold, colors.avatarTeal]
const tintOf = (name: string) => tints[[...name].reduce((sum, sign) => sum + sign.codePointAt(0)!, 0) % tints.length]

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const members = useMembers()
  const photo = members.find(member => member.name === name && member.status === 'aktiv')?.foto
  const shape = { width: size, height: size, borderRadius: size / 2 }
  if (photo && /^[a-f0-9]{16}$/.test(photo)) {
    return <Photo source={attachmentUrl(photo)} style={[styles.photo, shape]} />
  }
  return (
    <View aria-hidden style={[styles.initial, shape, { backgroundColor: tintOf(name) }]}>
      <T variant="label" style={{ fontSize: size * 0.42, lineHeight: size * 0.56 }}>{name.trim()[0]?.toUpperCase() ?? '–'}</T>
    </View>
  )
}

export function AvatarPair({ names, size = 36 }: { names: string[]; size?: number }) {
  const small = Math.round(size * 0.68)
  return (
    <View style={{ width: size, height: size }}>
      <Avatar name={names[0] ?? ''} size={small} />
      <View style={[styles.second, { borderRadius: size }]}><Avatar name={names[1] ?? ''} size={small} /></View>
    </View>
  )
}

const styles = StyleSheet.create({
  photo: { backgroundColor: colors.field },
  initial: { alignItems: 'center', justifyContent: 'center' },
  second: { position: 'absolute', right: 0, bottom: 0, borderWidth: 2, borderColor: colors.background }
})
