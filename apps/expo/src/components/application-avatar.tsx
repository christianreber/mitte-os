import { StyleSheet, View } from 'react-native'

import { geist } from '@/theme/morning'
import { desktopLayout, useDensity } from '@/theme/tokens'
import { Photo } from './photo'
import { T } from './text'

/** Applicants are not members. Never resolve a member photo by matching their names. */
export function ApplicationAvatar({ name, photo, list }: { name: string; photo?: string; list?: boolean }) {
  const { compact } = useDensity()
  const size = compact && list ? desktopLayout.avatar : 40
  const shape = [styles.photo, { width: size, height: size, borderRadius: size / 2 }]
  if (photo) return <Photo source={'data:image/jpeg;base64,' + photo} style={shape} />
  const words = name.trim().split(/\s+/)
  const letters = (words[0].slice(0, 1) + (words.length > 1 ? words.at(-1)!.slice(0, 1) : '')).toUpperCase()
  return <View style={shape} aria-hidden><T style={[styles.initials, { fontSize: size * 0.35 }]} maxFontSizeMultiplier={1}>{letters}</T></View>
}

const styles = StyleSheet.create({
  photo: { backgroundColor: '#E0EAF5', alignItems: 'center', justifyContent: 'center' },
  initials: { ...geist(525), color: '#426487' }
})
