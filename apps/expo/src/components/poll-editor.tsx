import { StyleSheet, View } from 'react-native'

import { pollProblem, startPoll } from '@/domain/polls'
import type { PollDraft } from '@/domain/polls'
import { colors, spacing } from '@/theme/tokens'

import { Button, IconButton } from './button'
import { Choice } from './choice'
import { DateField } from './date-field'
import { Field } from './form'
import { T } from './text'

type Props = {
  value?: PollDraft
  onChange: (value: PollDraft | undefined) => void
  opening?: boolean
  central?: boolean
  removable?: boolean
}

export function PollEditor({ value, onChange, opening, central, removable = true }: Props) {
  if (!value) return <Button label="Umfrage hinzufügen" icon="poll" variant="plain" onPress={() => onChange(startPoll(opening, central))} />
  const issue = pollProblem(value)
  const update = (patch: Partial<PollDraft>) => onChange({ ...value, ...patch })
  return (
    <View style={styles.group}>
      {value.title !== undefined && <Field label="Frage der Umfrage" maxLength={160} value={value.title} onChangeText={title => update({ title })} />}
      {value.options.map((option, index) => (
        <View key={index} style={styles.line}>
          <View style={styles.field}>
            <Field label={'Antwort ' + (index + 1)} value={option} maxLength={100}
              onChangeText={text => update({ options: value.options.with(index, text) })} />
          </View>
          {value.options.length > 2 && <IconButton label={'Antwort ' + (index + 1) + ' entfernen'} icon="close"
            onPress={() => update({ options: value.options.filter((_, n) => n !== index) })} />}
        </View>
      ))}
      {value.options.length < 10 && <Button label="Antwort ergänzen" icon="add" variant="plain" onPress={() => update({ options: [...value.options, ''] })} />}
      <Choice label="Auswahl" options={[{ value: 'single', label: 'Eine Antwort' }, { value: 'multiple', label: 'Mehrere Antworten' }]}
        value={value.multiple ? 'multiple' : 'single'} onChange={choice => update({ multiple: choice === 'multiple' })} />
      <Choice label="Ergebnis" options={[{ value: 'visible', label: 'Namen sichtbar' }, { value: 'hidden', label: 'Namen ausgeblendet' }]}
        value={value.hideNames ? 'hidden' : 'visible'} onChange={choice => update({ hideNames: choice === 'hidden' })} />
      {value.hideNames && <T variant="small" muted>Im Ergebnis erscheinen nur Anzahlen. Deine Auswahl wird pro Konto gespeichert, damit du sie ändern kannst.</T>}
      {opening && !central && <Choice label="Anzeige"
        options={[{ value: 'discussion', label: 'Nur in der Diskussion' }, { value: 'central', label: 'Auch unter Abstimmungen und auf Start' }]}
        value={value.central ? 'central' : 'discussion'}
        onChange={choice => update({ central: choice === 'central', deadline: choice === 'central' && !value.deadline ? startPoll(true, true).deadline : value.deadline })} />}
      <DateField time label={value.central ? 'Frist (Ortszeit)' : 'Frist (optional, Ortszeit)'} value={value.deadline}
        onChange={deadline => update({ deadline })} />
      <T variant="small" muted>Die Umfrage kann nach dem Veröffentlichen nicht mehr geändert werden.</T>
      {!!issue && <T variant="small" color={colors.warning}>{issue}</T>}
      {!central && removable && <Button label="Umfrage entfernen" variant="plain" onPress={() => onChange(undefined)} />}
    </View>
  )
}
const styles = StyleSheet.create({
  group: { gap: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: spacing.md },
  line: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end' },
  field: { flex: 1 }
})
