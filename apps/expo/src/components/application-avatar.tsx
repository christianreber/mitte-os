import { StyleSheet, View } from 'react-native'

import { geist } from '@/theme/morning'
import { Photo } from './photo'
import { T } from './text'

/** Applicants are not members. Never resolve a member photo by matching their names. */
export function ApplicationAvatar({ name, photo }: { name: string; photo?: string }) {
  if (photo) return <Photo source={'data:image/jpeg;base64,' + photo} style={styles.photo} />
  const words = name.trim().split(/\s+/)
  const letters = (words[0].slice(0, 1) + (words.length > 1 ? words.at(-1)!.slice(0, 1) : '')).toUpperCase()
  return <View style={styles.photo} aria-hidden><T style={styles.initials} maxFontSizeMultiplier={1}>{letters}</T></View>
}

const styles = StyleSheet.create({
  photo: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#E0EAF5', alignItems: 'center', justifyContent: 'center' },
  initials: { ...geist(525), color: '#426487', fontSize: 14 }
})
