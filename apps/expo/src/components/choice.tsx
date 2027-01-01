import { useState } from 'react'
import { FlatList, KeyboardAvoidingView, Modal, Platform, StyleSheet, View } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { colors, spacing } from '@/theme/tokens'

import { IconButton } from './button'
import { Field } from './form'
import { Icon } from './icon'
import { Chips, Empty, Row } from './list'
import { T } from './text'

export type ChoiceProps = {
  label: string
  options: { value: string; label: string }[]
  value: string
  onChange: (value: string) => void
}

export function Choice(props: ChoiceProps) {
  if (props.options.length > 10) return <SearchableChoice {...props} />
  return <View><T variant="label">{props.label}</T><Chips {...props} /></View>
}

/** Keep large teams and member directories out of the editor's horizontal scroll area. */
function SearchableChoice({ label, options, value, onChange }: ChoiceProps) {
  const [search, setSearch] = useState<string | null>(null)
  const close = () => setSearch(null)
  const query = search?.trim().toLocaleLowerCase('de')
  return (
    <View>
      <Row title={label} subtitle={options.find(option => option.value === value)?.label}
        trailing={<Icon name="next" size={14} />} onPress={() => setSearch('')} />
      {search !== null && (
        <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
          <SafeAreaView style={styles.sheet}>
            <KeyboardAvoidingView style={styles.content} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
              <View style={styles.header}>
                <T variant="heading" role="heading">{label}</T>
                <IconButton icon="close" label="Auswahl schließen" onPress={close} />
              </View>
              <Field label="Suchen" value={search} onChangeText={setSearch} autoCorrect={false} />
              <FlatList
                data={query ? options.filter(option => option.label.toLocaleLowerCase('de').includes(query)) : options}
                keyExtractor={option => option.value} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
                ListEmptyComponent={<Empty text="Keine Treffer." icon="members" />}
                renderItem={({ item }) => <Row title={item.label} selected={value === item.value}
                  trailing={value === item.value && <Icon name="check" color={colors.accent} />}
                  onPress={() => { onChange(item.value); close() }} />}
              />
            </KeyboardAvoidingView>
          </SafeAreaView>
        </Modal>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.background },
  content: { flex: 1, padding: spacing.lg, gap: spacing.md },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }
})
