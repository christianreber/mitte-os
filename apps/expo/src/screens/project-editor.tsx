import { randomUUID } from 'expo-crypto'
import { router, useNavigation } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Button } from '@/components/button'
import { Choice } from '@/components/choice'
import { Field } from '@/components/form'
import { successFeedback } from '@/components/haptics'
import { showError } from '@/components/notice'
import { openLink } from '@/components/open-link'
import { Page } from '@/components/page'
import { T } from '@/components/text'
import { setDraft, useDraft } from '@/data/drafts'
import { save, useWorkspace } from '@/data/workspace'
import { applyProjectDraft, planned, projectProblem, reviewProjectDraft, startProjectDraft } from '@/domain/project-editor'
import type { ProjectDraft } from '@/domain/project-editor'
import { canEditProject, phaseNames } from '@/domain/projects'
import { colors, isWeb, spacing } from '@/theme/tokens'

import { MissingScreen } from './missing'

const phases = [planned, 0, 1, 2, 3].map(phase => ({ label: phaseNames[phase]!, value: String(phase) }))
const unassigned = { value: '', label: 'Noch offen' }

export function ProjectEditor({ id }: { id?: string }) {
  const { data, profile, pending } = useWorkspace()
  const navigation = useNavigation()
  const key = `project/${profile.id}/${id ?? 'new'}`
  const stored = useDraft(key).project
  // Keep the new UUID across retries, even if the server response never arrives.
  const [projectId] = useState(() => id ?? stored?.id ?? randomUUID())
  const [busy, setBusy] = useState(false)
  const current = data.projekte.find(entry => entry.id === projectId)
  if (id && (!current || !canEditProject(current, data.teams, profile))) {
    return <MissingScreen text="Dieses Projekt gibt es nicht mehr oder du kannst es nicht bearbeiten." />
  }

  const draft = stored ?? startProjectDraft(projectId, id ? current : undefined)
  const { fields } = draft
  const next = applyProjectDraft(draft, current)
  const issue = next && projectProblem(next, current, data, profile)
  const saving = busy || pending.has(`projekte/${projectId}`)
  const teams = data.teams.filter(team => profile.verwaltung || team.mitglieder.includes(profile.name))
  const leads = data.konten.filter(member => member.status === 'aktiv').map(member => ({ label: member.name, value: member.name }))
  if (current?.person && !leads.some(option => option.value === current.person)) {
    leads.unshift({ label: current.person + ' (inaktiv)', value: current.person })
  }

  function update(change: Partial<ProjectDraft['fields']>) {
    if (!saving) setDraft(key, { project: { ...draft, fields: { ...fields, ...change } } })
  }
  async function submit() {
    if (saving || issue || !next) return
    setBusy(true)
    const result = await save('projekte', projectId, latest => applyProjectDraft(draft, latest))
    setBusy(false)
    if (!result.ok) return showError(result.message)
    setDraft(key, { project: undefined })
    if (!navigation.isFocused()) return
    successFeedback()
    if (id && router.canGoBack()) router.back()
    else router.replace(`/project/${projectId}`)
  }
  function advancedEditor() {
    const path = id ? `/os/projekt/${id}/bearbeiten?classic=1` : '/os/projekt/neu?classic=1&aus=projekte'
    if (isWeb) window.open(path, '_blank', 'noopener,noreferrer')
    else void openLink(path)
  }

  return (
    <Page title={id ? 'Projekt bearbeiten' : 'Neues Projekt'}>
      <Field label="Projektname" value={fields.titel} maxLength={60} editable={!saving} onChangeText={titel => update({ titel })} />
      {current?.team && !profile.verwaltung
        ? <T>Team · {teams.find(team => team.id === current.team)?.name}</T>
        : <Choice label="Team" options={[unassigned, ...teams.map(team => ({ value: team.id, label: team.name }))]}
            value={fields.team} onChange={team => update({ team })} />}
      <Choice label="Verantwortlich" options={[unassigned, ...leads]} value={fields.person} onChange={person => update({ person })} />
      <Choice label="Status" options={phases} value={String(fields.phase)} onChange={phase => update({ phase: Number(phase) })} />
      <Field label="Projektbeschreibung" value={fields.ziel} multiline editable={!saving} onChangeText={ziel => update({ ziel })} />
      {!next && current && (
        <View style={styles.review}>
          <T variant="label" role="alert">Das Projekt wurde inzwischen geändert. Vergleiche deinen Entwurf mit dem aktuellen Stand.</T>
          <T selectable>{current.titel} · {phaseNames[current.phase]} · {teams.find(team => team.id === current.team)?.name ?? 'Team noch offen'} · {current.person || 'Verantwortung noch offen'}</T>
          {!!current.ziel && <T selectable>{current.ziel}</T>}
          <Button variant="secondary" label="Entwurf auf neuen Stand übertragen" onPress={() => setDraft(key, { project: reviewProjectDraft(draft, current) })} />
        </View>
      )}
      {!!issue && !!fields.titel.trim() && <T role="alert" color={colors.warning}>{issue}</T>}
      <T variant="small" muted>Alle Mitglieder können das Projekt sehen.</T>
      <Button label={id ? 'Speichern' : 'Projekt erstellen'} busy={saving} disabled={!!issue || !next} onPress={() => { void submit() }} />
      <Button variant="plain" icon="link" label="Erweiterter Editor im Web" onPress={advancedEditor} />
      <T variant="small" muted>Öffnet Symbole und Anhänge in einem eigenen Fenster. Ungespeicherte Eingaben bleiben hier.</T>
    </Page>
  )
}

const styles = StyleSheet.create({ review: { gap: spacing.sm, backgroundColor: colors.muted, padding: spacing.md } })
