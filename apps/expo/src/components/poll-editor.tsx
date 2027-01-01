import { StyleSheet, TextInput, View } from 'react-native'

import { noteActivity } from '@/data/polling'
import { pollProblem, startPoll } from '@/domain/polls'
import type { PollDraft } from '@/domain/polls'
import { geist, morning, useMorning } from '@/theme/morning'
import { colors, desktop, radius, spacing } from '@/theme/tokens'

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
  const { type, target, compact } = useMorning()
  if (!value) return (
    <View style={styles.start}>
      <Button label="Umfrage hinzufügen" icon="poll" variant="secondary" onPress={() => onChange(startPoll(opening, central))} />
    </View>
  )
  const issue = pollProblem(value)
  const update = (patch: Partial<PollDraft>) => onChange({ ...value, ...patch })
  return (
    <View style={styles.group}>
      {value.title !== undefined && <Field label="Frage der Umfrage" maxLength={160} value={value.title} onChangeText={title => update({ title })} />}
      <T variant="label" role="heading" aria-level={2}>Antworten</T>
      {value.options.map((option, index) => {
        const label = 'Antwort ' + (index + 1)
        return (
          <View key={index} style={styles.line}>
            <TextInput testID={label} aria-label={label} placeholder={label} placeholderTextColor={morning.muted}
              value={option} maxLength={100} onChange={noteActivity} selectionColor={morning.accent}
              style={[styles.field, compact ? desktop.field : { minHeight: target }, { fontSize: type.body }]}
              onChangeText={text => update({ options: value.options.with(index, text) })} />
            {value.options.length > 2 && <IconButton label={label + ' entfernen'} icon="close" size={15}
              onPress={() => update({ options: value.options.filter((_, n) => n !== index) })} />}
          </View>
        )
      })}
      {value.options.length < 10 && <Button label="Antwort ergänzen" icon="add" variant="plain" onPress={() => update({ options: [...value.options, ''] })} />}
      <View style={styles.settings}>
      <Choice label="Auswahl" options={[{ value: 'single', label: 'Eine Antwort' }, { value: 'multiple', label: 'Mehrere Antworten' }]}
        value={value.multiple ? 'multiple' : 'single'} onChange={choice => update({ multiple: choice === 'multiple' })} />
      <Choice label="Ergebnis" options={[{ value: 'visible', label: 'Namen sichtbar' }, { value: 'hidden', label: 'Namen ausgeblendet' }]}
        value={value.hideNames ? 'hidden' : 'visible'} onChange={choice => update({ hideNames: choice === 'hidden' })} />
      </View>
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
  start: { alignSelf: 'flex-start' },
  group: { gap: spacing.sm, borderTopWidth: 1, borderTopColor: morning.line, paddingTop: spacing.md },
  settings: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, paddingVertical: spacing.xs },
  line: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.md, backgroundColor: morning.card, borderWidth: 1, borderColor: morning.line },
  field: { ...geist(), flex: 1, minWidth: 0, color: morning.text, borderRadius: radius.md, paddingHorizontal: spacing.md }
})
