import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { useMorning } from '@/theme/morning'
import { colors, spacing } from '@/theme/tokens'

import { IconButton } from './button'
import { T } from './text'

type Props = { title: string; edit?: { label: string; onPress: () => void }; leading?: ReactNode }

/** Editing is always the pencil beside the title, level with its first line. `leading` is a symbol before it. */
export function TitleLine({ title, edit, leading }: Props) {
  const { type, target } = useMorning()
  return (
    <View style={styles.line}>
      {leading && <View style={[styles.leading, { height: type.titleLine }]}>{leading}</View>}
      <T variant="title" selectable role="heading" aria-level={1} style={styles.title}>{title}</T>
      {edit && <View style={{ marginVertical: (type.titleLine - target) / 2 }}>
        <IconButton label={edit.label} icon="edit" color={colors.text} onPress={edit.onPress} />
      </View>}
    </View>
  )
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  leading: { justifyContent: 'center' },
  title: { flex: 1, minWidth: 0, letterSpacing: -0.75 }
})
