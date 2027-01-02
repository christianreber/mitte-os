import { StyleSheet, View } from 'react-native'

import { attachmentUrl } from '@/data/config'
import { useMembers } from '@/data/workspace'
import { geist } from '@/theme/morning'
import { colors, desktopLayout, useDensity } from '@/theme/tokens'

import { Photo } from './photo'
import { T } from './text'

const tints = [colors.accentSoft, colors.warningSoft, colors.avatarBlue, colors.avatarLilac, colors.avatarGold, colors.avatarTeal]
const tintOf = (name: string) => tints[[...name].reduce((sum, sign) => sum + sign.codePointAt(0)!, 0) % tints.length]

const monogramColors = [
  ['#F3DFD2', '#A04422'], ['#DCEBE4', '#256848'], ['#EAE2F4', '#7753A4'],
  ['#F3E9CB', '#83621A'], ['#E0EAF5', '#426487']
]

export function Avatar({ name, size: customSize, morning = true }: { name: string; size?: number; morning?: boolean }) {
  const size = useAvatarSize(customSize)
  const members = useMembers()
  const photo = members.find(member => member.name === name && member.status === 'aktiv')?.foto
  const shape = { width: size, height: size, borderRadius: size / 2 }
  if (photo && /^[a-f0-9]{16}$/.test(photo)) {
    return <Photo source={attachmentUrl(photo)} style={[styles.photo, shape]} />
  }
  if (morning) {
    const words = name.trim().split(/\s+/)
    const initials = (words[0].slice(0, 1) + (words.length > 1 ? words.at(-1)!.slice(0, 1) : '')).toUpperCase()
    const [backgroundColor, color] = monogramColors[(name.codePointAt(0) ?? 0) % monogramColors.length]
    return (
      <View aria-hidden style={[styles.initial, shape, { backgroundColor }]}>
        <T maxFontSizeMultiplier={1} style={{ ...geist(615), color, fontSize: size * 0.36, lineHeight: size * 0.5 }}>{initials || '–'}</T>
      </View>
    )
  }
  return (
    <View aria-hidden style={[styles.initial, shape, { backgroundColor: tintOf(name) }]}>
      <T variant="label" style={{ fontSize: size * 0.42, lineHeight: size * 0.56 }}>{name.trim()[0]?.toUpperCase() ?? '–'}</T>
    </View>
  )
}

function useAvatarSize(size?: number) {
  const { compact } = useDensity()
  return size ?? (compact ? desktopLayout.avatar : 36)
}

export function AvatarPair({ names, size: customSize }: { names: string[]; size?: number }) {
  const size = useAvatarSize(customSize)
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
