import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import type { Task } from '@/domain/types'
import { testLabel } from '@/domain/workshop'
import type { Proposal, TestCase } from '@/domain/workshop'
import { colors, radius, spacing } from '@/theme/tokens'

import { Avatar } from './avatar'
import { Button } from './button'
import { Icon } from './icon'
import { Chips } from './list'
import { T } from './text'

type Example = Exclude<TestCase, 'toggle'>

/** Only display local component fixtures. No remote page, patch or agent HTML is executed. */
export function ProposalPreview({ item, parent, task, onTest }: {
  item: Proposal; parent?: Proposal; task: Task; onTest: (testCase: TestCase) => void
}) {
  const [before, setBefore] = useState(false)
  const [example, setExample] = useState<Example>('normal')
  const [open, setOpen] = useState(true)
  const output = before ? parent?.output : item.output
  const profile = item.output.example === 'profile'
  const detail = output?.layout === 'detail'
  const name = example === 'long' ? 'Alexandra Winter-Königsberger aus dem Bürgerbüro' : 'Kim Beispiel'
  const title = example === 'long' ? task.titel + ' für den nächsten gemeinsamen Arbeitstermin vorbereiten' : task.titel
  const cases: Example[] = ['normal', 'long', 'missing']
  const options = cases.map(value => ({ value, label: testLabel(item.output.example, value) }))
  return (
    <View style={styles.group}>
      <View style={styles.canvas}>
        {before && <T variant="small" muted>{parent ? parent.title + ' · V' + parent.version : 'Ausgangsbeispiel'}</T>}
        {profile ? <>
          {open && <View style={styles.example}>
            {output && <View style={[styles.line, styles.identity, detail && styles.divider]}>
              {example === 'missing' ? <Icon name="account" size={30} /> : <Avatar name={name} size={34} />}
              <T variant="heading" style={styles.grow} numberOfLines={detail ? 3 : 1}>{name}</T>
            </View>}
            <View style={styles.line}><Icon name="account" /><T>Mein Profil</T></View>
            <View style={styles.line}><Icon name="settings" /><T>Einstellungen</T></View>
          </View>}
          <Button icon="account" variant="secondary" label={open ? 'Kontomenü schließen' : 'Kontomenü öffnen'}
            onPress={() => { setOpen(!open); if (!before && !open) onTest('toggle') }} />
        </> : <View style={styles.example}>
          <View style={styles.line}>
            {output && <Icon name="tasks" color={colors.accent} />}
            <T variant="heading" style={styles.grow} numberOfLines={detail ? 4 : 1}>{title}</T>
          </View>
          {output && <T variant="small" muted>{example === 'missing' ? 'Nicht zugeteilt' : 'Offen'}</T>}
          {detail && <T muted>{example === 'missing' ? 'Noch niemand zuständig' : task.person || name}</T>}
        </View>}
      </View>
      <View style={styles.controls}>
        <Chips label="Testfall" value={example} options={options} onChange={value => {
          setExample(value)
          setBefore(false)
          setOpen(true)
          onTest(value)
        }} />
        <Button label={before ? 'Vorschlag anzeigen' : parent ? 'Vorgänger anzeigen' : 'Vorher anzeigen'}
          variant="plain" onPress={() => setBefore(!before)} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  group: { gap: spacing.xs },
  controls: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  grow: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  canvas: { alignItems: 'center', padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.sidebar, gap: spacing.md },
  example: { width: '100%', maxWidth: 320, padding: spacing.lg, gap: spacing.md, backgroundColor: colors.card,
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.line },
  identity: { paddingBottom: spacing.sm },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.line }
})
