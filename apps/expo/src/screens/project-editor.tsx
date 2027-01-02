import { randomUUID } from 'expo-crypto'
import { router, useNavigation } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Button } from '@/components/button'
import { Choice } from '@/components/choice'
import { WritingField } from '@/components/writing-field'
import { Field } from '@/components/form'
import { successFeedback } from '@/components/haptics'
import { showError } from '@/components/notice'
import { Page } from '@/components/page'
import { PlanningActions } from '@/components/planning'
import { ProjectSymbol, projectSymbols } from '@/components/project-symbol'
import { T } from '@/components/text'
import { toUploads, withAttachments } from '@/data/attachments'
import { setDraft, useDraft } from '@/data/drafts'
import { save, useWorkspace } from '@/data/workspace'
import { decisionOf } from '@/domain/discussions'
import { applyProjectDraft, planned, projectProblem, reviewProjectDraft, startProjectDraft } from '@/domain/project-editor'
import type { ProjectDraft } from '@/domain/project-editor'
import { canEditProject, phaseNames } from '@/domain/projects'
import { colors, isWeb, spacing } from '@/theme/tokens'

import { MissingScreen } from './missing'

const phases = [planned, 0, 1, 2, 3].map(phase => ({ label: phaseNames[phase]!, value: String(phase) }))
const unassigned = { value: '', label: 'Noch offen' }

export function ProjectEditor({ id, decision, team }: { id?: string; decision?: string; team?: string }) {
  const { data, profile, pending } = useWorkspace()
  const navigation = useNavigation()
  const source = data.fragen.find(entry => entry.id === decision)
  const key = `project/${profile.id}/${id ?? 'new'}/${decision ?? ''}/${team ?? ''}`
  const { project: stored, images } = useDraft(key)
  const [picking, setPicking] = useState(false)
  // Keep the new UUID across retries, even if the server response never arrives.
  const [projectId] = useState(() => id ?? stored?.id ?? randomUUID())
  const [busy, setBusy] = useState(false)
  const current = data.projekte.find(entry => entry.id === projectId)
  if (id && (!current || !canEditProject(current, data.teams, profile))) {
    return <MissingScreen text="Dieses Projekt gibt es nicht mehr oder du kannst es nicht bearbeiten." />
  }

  if (decision && (!source || !decisionOf(source))) return <MissingScreen text="Diese Entscheidung ist nicht verfügbar." />
  const draft = stored ?? startProjectDraft(projectId, id ? current : undefined, { team: team ?? '', frage: source?.id })
  const { fields } = draft
  const submission = images.length ? { ...draft, fields: { ...fields, ziel: withAttachments(fields.ziel, images) } } : draft
  const next = applyProjectDraft(submission, current)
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
    if (saving || picking || issue || !next) return
    setBusy(true)
    const result = await save('projekte', projectId, latest => applyProjectDraft(submission, latest), { images: toUploads(images) })
    setBusy(false)
    if (!result.ok) return showError(result.message)
    setDraft(key, { project: undefined, images: [] })
    if (!navigation.isFocused()) return
    successFeedback()
    if (id && router.canGoBack()) router.back()
    else router.replace(`/project/${projectId}`)
  }

  return (
    <Page title={id ? 'Projekt bearbeiten' : 'Neues Projekt'}>
      <Field label="Projektname" value={fields.titel} maxLength={60} editable={!saving} onChangeText={title => update({ titel: title })} />
      <View style={styles.properties}>
        <View style={styles.group}>
          {source && <T muted>Aus der Entscheidung „{decisionOf(source)?.ergebnis}“</T>}
          {current?.team && !profile.verwaltung
            ? <T>Team · {teams.find(team => team.id === current.team)?.name}</T>
            : <Choice label="Team" options={[unassigned, ...teams.map(team => ({ value: team.id, label: team.name }))]}
                value={fields.team} onChange={team => update({ team })} />}
          <Choice label="Verantwortlich" options={[unassigned, ...leads]} value={fields.person} onChange={person => update({ person })} />
          <Choice label="Status" options={phases} value={String(fields.phase)} onChange={phase => update({ phase: Number(phase) })} />
        </View>
        <View style={styles.group}>
          <View style={styles.symbol}>
            <View style={isWeb && styles.beside}><ProjectSymbol value={fields.symbol} /></View>
            <View style={styles.picker}>
              <Choice label="Projektsymbol" value={fields.symbol ?? 'projekte'} options={projectSymbols} onChange={symbol => update({ symbol })} />
            </View>
          </View>
          <T variant="label">Projektbeschreibung</T>
          <WritingField label="Projektbeschreibung" value={fields.ziel} disabled={saving} draftKey={key}
            change={description => update({ ziel: description })} onPicking={setPicking} />
        </View>
      </View>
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
      <PlanningActions>
        <Button label="Abbrechen" variant="plain" disabled={saving || picking}
          onPress={() => router.canGoBack() ? router.back() : router.replace('/projects')} />
        <Button label={id ? 'Speichern' : 'Projekt erstellen'} busy={saving} disabled={picking || !!issue || !next} onPress={() => { void submit() }} />
      </PlanningActions>
    </Page>
  )
}

const styles = StyleSheet.create({
  properties: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xl },
  group: { flexGrow: 1, flexBasis: 262, minWidth: 0, gap: spacing.md },
  review: { gap: spacing.sm, backgroundColor: colors.muted, padding: spacing.md },
  symbol: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  // The web picker has its label above. Level the symbol with the field, not with both.
  beside: { marginTop: 25 },
  picker: { flex: 1 }
})
