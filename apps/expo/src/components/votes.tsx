import { Pressable, StyleSheet, View } from 'react-native'

import { vote } from '@/data/actions'
import { useSelection } from '@/data/workspace'
import { ownVote, score, scoreText } from '@/domain/discussions'
import type { Votes as VoteLists } from '@/domain/types'
import { geist, morning, useMorning } from '@/theme/morning'
import { radius } from '@/theme/tokens'

import { tapFeedback } from './haptics'
import { MorningIcon } from './morning-icon'
import { showError } from './notice'
import { T } from './text'

type Props = { discussion: string; number: number; item: VoteLists; closed: boolean }

export function Votes({ discussion, number, item, closed }: Props) {
  const name = useSelection(state => state.profile.name)
  const { target } = useMorning()
  const reply = number > 0
  const arrowSize = 15
  const own = ownVote(item, name ?? '')
  const total = score(item)
  async function choose(choice: 1 | -1) {
    tapFeedback()
    const result = await vote(discussion, number, own === choice ? 0 : choice)
    if (!result.ok) showError(result.message)
  }
  function arrow(value: 1 | -1) {
    const active = own === value
    const label = value === 1 ? 'Dafür stimmen' : 'Dagegen stimmen'
    return (
      <Pressable testID={label} accessibilityRole="button" accessibilityLabel={label} disabled={closed}
        accessibilityState={{ disabled: closed, selected: active }} aria-pressed={active} onPress={() => { void choose(value) }}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
          styles.arrow, { height: target, width: target }, !closed && (pressed || hovered) && styles.hover,
          !reply && active && (value === 1 ? styles.up : styles.down)
        ]}>
        <MorningIcon name={value === 1 ? 'arrowUp' : 'arrowDown'} size={arrowSize}
          color={active ? value === 1 ? morning.green : morning.accent : morning.muted} />
      </Pressable>
    )
  }
  return (
    <View role="group" aria-label="Bewertung" style={[styles.group, reply ? { marginLeft: (arrowSize - target) / 2 } : styles.pill]}>
      {arrow(1)}
      <T variant={reply ? 'body' : 'small'} muted={reply} aria-label={`${scoreText(total)} ${Math.abs(total) === 1 ? 'Punkt' : 'Punkte'}`}
        style={[styles.score, reply ? styles.inlineScore : styles.pillScore]}>{scoreText(total)}</T>
      {arrow(-1)}
    </View>
  )
}
const styles = StyleSheet.create({
  group: { flexDirection: 'row', alignItems: 'center' },
  pill: { borderRadius: radius.full, backgroundColor: morning.card, borderWidth: 1, borderColor: morning.line },
  arrow: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.full },
  hover: { backgroundColor: morning.sidebar },
  up: { backgroundColor: '#DFEEE6' },
  down: { backgroundColor: morning.selected },
  inlineScore: { minWidth: 10 },
  pillScore: { ...geist(525), minWidth: 23 },
  score: { textAlign: 'center', fontVariant: ['tabular-nums'] }
})
