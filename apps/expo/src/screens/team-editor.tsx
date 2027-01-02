import { randomUUID } from 'expo-crypto'
import { router, useNavigation } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Avatar } from '@/components/avatar'
import { Button, IconButton } from '@/components/button'
import { Choice } from '@/components/choice'
import { Field } from '@/components/form'
import { successFeedback } from '@/components/haptics'
import { showError } from '@/components/notice'
import { Page } from '@/components/page'
import { PlanningActions } from '@/components/planning'
import { T } from '@/components/text'
import { useFormDraft } from '@/data/drafts'
import { save, useWorkspace } from '@/data/workspace'
import { applyTeamDraft, canEditTeam, teamProblem } from '@/domain/teams'
import type { Team } from '@/domain/types'
import { colors, desktopLayout, spacing, useDensity } from '@/theme/tokens'

import { MissingScreen } from './missing'

export function TeamEditor({ id }: { id?: string }) {
  const { data, profile, pending } = useWorkspace()
  const { compact } = useDensity()
  const navigation = useNavigation()
  const [newId] = useState(() => id ?? randomUUID())
  const [busy, setBusy] = useState(false)
  const existing = id ? data.teams.find(entry => entry.id === id) : undefined
  const [draft, setDraft, clear] = useFormDraft<{ base?: Team; value: Team }>(`team/${profile.id}/${id ?? 'new'}`, {
    base: existing, value: existing ?? { id: newId, name: '', mitglieder: [profile.name] }
  })
  const { base, value } = draft
  const current = data.teams.find(entry => entry.id === value.id)
  if (id && (!current || !canEditTeam(current, profile))) {
    return <MissingScreen text="Dieses Team gibt es nicht mehr oder du kannst es nicht bearbeiten." />
  }

  const next = applyTeamDraft(base, value, current)
  const issue = next && teamProblem(next, current, data, profile)
  const saving = busy || pending.has('teams/' + value.id)
  const options = data.konten.filter(member => member.status === 'aktiv' && !value.mitglieder.includes(member.name))
  function update(change: Partial<Team>) {
    if (!saving) setDraft({ base, value: { ...value, ...change } })
  }
  async function submit() {
    if (!next || issue || saving) return
    setBusy(true)
    const result = await save('teams', value.id, latest => applyTeamDraft(base, value, latest))
    setBusy(false)
    if (!result.ok) return showError(result.message)
    clear()
    if (!navigation.isFocused()) return
    successFeedback()
    if (id && router.canGoBack()) router.back()
    else router.replace(`/team/${value.id}`)
  }
  return (
    <Page title={id ? 'Team bearbeiten' : 'Neues Team'}>
      <Field label="Teamname" value={value.name} maxLength={48} editable={!saving} onChangeText={name => update({ name })} />
      <View>
        <T variant="heading" role="heading" aria-level={2}>Mitglieder</T>
        {value.mitglieder.map(name => (
          <View key={name} style={styles.member}>
            <Avatar morning name={name} size={compact ? desktopLayout.avatar : 28} />
            <T style={styles.name}>{name}{name === profile.name ? ' (du)' : ''}</T>
            <IconButton label={name + ' entfernen'} icon="close" disabled={saving}
              onPress={() => update({ mitglieder: value.mitglieder.filter(item => item !== name) })} />
          </View>
        ))}
      </View>
      {!!options.length && (
        <Choice label="Mitglied hinzufügen" value="" options={[
          { label: 'Person auswählen', value: '' }, ...options.map(member => ({ label: member.name, value: member.name }))
        ]} onChange={name => { if (name) update({ mitglieder: [...value.mitglieder, name] }) }} />
      )}
      {!next && current && (
        <>
          <T role="alert">Das Team wurde inzwischen geändert. Aktuell gehört zu „{current.name}“ diese Gruppe: {current.mitglieder.join(', ')}.</T>
          <Button variant="secondary" label="Aktuellen Stand übernehmen" onPress={clear} />
        </>
      )}
      {!!issue && !!value.name.trim() && <T role="alert" color={colors.warning}>{issue}</T>}
      <T variant="small" muted>Alle Mitglieder sehen das Team. Wer dazugehört, kann es und seine Projekte bearbeiten.</T>
      {id && !profile.verwaltung && !value.mitglieder.includes(profile.name) &&
        <T color={colors.warning}>Nach dem Speichern kannst du dieses Team nicht mehr bearbeiten.</T>}
      <PlanningActions>
        <Button label="Abbrechen" variant="plain" disabled={saving}
          onPress={() => router.canGoBack() ? router.back() : router.replace('/team')} />
        <Button label={id ? 'Speichern' : 'Team erstellen'} busy={saving} disabled={!!issue || !next} onPress={() => { void submit() }} />
      </PlanningActions>
    </Page>
  )
}
const styles = StyleSheet.create({
  member: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  name: { flex: 1 }
})
