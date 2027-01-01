import { BottomSheet, RNHostView } from '@expo/ui'
import { useState } from 'react'
import { Keyboard, Pressable, StyleSheet, View } from 'react-native'

import { agents, connections, connectionLabel } from '@/domain/workshop'
import type { Agent, Connection } from '@/domain/workshop'
import { colors, spacing, touchTarget } from '@/theme/tokens'

import { Icon } from './icon'
import { Row } from './list'
import { T } from './text'

export type PickerProps = {
  current: Agent; connection: Connection; active: boolean; disabled: boolean
  onAgent: (agent: Agent) => void; onConnection: (connection: Connection) => void
}

export function AgentPicker({ current, connection, active, onAgent, onConnection, disabled }: PickerProps) {
  const [sheet, setSheet] = useState<'agent' | 'access'>()
  const check = <Icon name="check" color={colors.accent} />
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={active ? 'Agent: ' + current : 'Agent beauftragen'}
      disabled={disabled} onPress={() => { Keyboard.dismiss(); setSheet('agent') }} style={styles.trigger}>
      <Icon name="agent" size={18} color={colors.accent} />
      <T variant="label">{active ? current : 'Agent'}</T>
      {active && <Icon name="expand" size={14} />}
    </Pressable>
    <BottomSheet isPresented={!!sheet} onDismiss={() => setSheet(undefined)}>
      <RNHostView matchContents>
        <View style={styles.sheet}>
          <T variant="small" muted style={styles.caption}>{sheet === 'access' ? 'Zugang · nur Simulation' : 'Agent auswählen'}</T>
          {sheet === 'access' ? connections.map(value => <Row key={value} title={connectionLabel[value]}
            trailing={value === connection ? check : undefined} onPress={() => { setSheet(undefined); onConnection(value) }} />) : <>
            {agents.map(agent => <Row key={agent} title={agent} trailing={agent === current ? check : undefined}
              onPress={() => { setSheet(undefined); onAgent(agent) }} />)}
            <Row title="Zugang" subtitle={connectionLabel[connection]} trailing={<Icon name="next" />} onPress={() => setSheet('access')} />
          </>}
        </View>
      </RNHostView>
    </BottomSheet>
  </>
}

const styles = StyleSheet.create({
  trigger: { minHeight: touchTarget, paddingHorizontal: spacing.sm, alignItems: 'center', flexDirection: 'row', gap: spacing.xs },
  sheet: { paddingVertical: spacing.md },
  caption: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }
})
