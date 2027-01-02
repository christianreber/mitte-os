import { StyleSheet, View } from 'react-native'

import { useMorning } from '@/theme/morning'
import { colors, spacing } from '@/theme/tokens'

import { IconButton } from './button'
import { T } from './text'

type Props = { title: string; edit?: { label: string; onPress: () => void } }

/** Editing is always the pencil beside the title, level with its first line. */
export function TitleLine({ title, edit }: Props) {
  const { type, target } = useMorning()
  return (
    <View style={styles.line}>
      <T variant="title" selectable role="heading" aria-level={1} style={styles.title}>{title}</T>
      {edit && <View style={{ marginVertical: (type.titleLine - target) / 2 }}>
        <IconButton label={edit.label} icon="edit" color={colors.text} onPress={edit.onPress} />
      </View>}
    </View>
  )
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-start', flexGrow: 1, flexShrink: 1, minWidth: 132, gap: spacing.md },
  title: { flex: 1, minWidth: 0, letterSpacing: -0.75 }
})
