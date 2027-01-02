import { Link, router } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet, TextInput, View } from 'react-native'

import { Avatar } from '@/components/avatar'
import { Empty } from '@/components/list'
import { MorningIcon } from '@/components/morning-icon'
import { ListPage } from '@/components/page'
import { PhaseBadge, PlanningToolbar } from '@/components/planning'
import { FilterChoice } from '@/components/filter-choice'
import { ProjectSymbol } from '@/components/project-symbol'
import { T } from '@/components/text'
import { noteActivity } from '@/data/polling'
import { useWorkspace } from '@/data/workspace'
import { plainText } from '@/domain/markdown'
import { phaseNames, projectDirectory } from '@/domain/projects'
import { geist, morning, useMorning } from '@/theme/morning'
import { colors, desktopLayout, spacing, useDensity } from '@/theme/tokens'

const phases = [{ value: '', label: 'Alle Status' }, ...phaseNames.map((label, index) => ({ value: String(index), label }))]

function ProjectRow({ entry, locked }: { entry: ReturnType<typeof projectDirectory>[number]; locked: boolean }) {
  const { project, team, progress } = entry
  const { type, phone, compact } = useMorning()
  const [hovered, setHovered] = useState(false)
  const description = !locked && project.ziel.trim() ? plainText(project.ziel) : ''
  return (
    <Link href={`/project/${project.id}`} asChild>
      <Pressable accessibilityRole="link" style={StyleSheet.flatten([styles.row, compact && styles.compact, hovered && styles.hover])}
        onHoverIn={() => setHovered(true)} onHoverOut={() => setHovered(false)}>
        <View style={styles.heading}>
          <ProjectSymbol value={project.symbol} size={24} />
          <T style={[styles.title, { fontSize: compact ? type.body : type.section }]} numberOfLines={2}>{project.titel}</T>
          <PhaseBadge label={phaseNames[project.phase]} active={project.phase === 0} />
        </View>
        <View style={[styles.details, !phone && styles.inset]}>
          {!!description && <T muted numberOfLines={2}>{description}</T>}
          <View style={styles.metadata}>
            {!!project.person && <Avatar morning name={project.person} size={compact ? desktopLayout.avatar : 22} />}
            <T variant="small" style={styles.owner}>{project.person || 'Verantwortung noch offen'}</T>
            <MorningIcon name="members" size={15} color={morning.muted} />
            <T variant="small" muted>{team || 'Team noch offen'}</T>
            {progress && <T variant="small" muted accessibilityLabel={`${progress.done} von ${progress.total} Aufgaben erledigt`}>
              {Math.round(progress.done * 100 / progress.total)} %
            </T>}
          </View>
        </View>
      </Pressable>
    </Link>
  )
}

export function ProjectsScreen() {
  const { data, profile } = useWorkspace()
  const { field, type } = useDensity()
  const [search, setSearch] = useState('')
  const [team, setTeam] = useState('')
  const [phase, setPhase] = useState('')
  const entries = projectDirectory(data, search).filter(({ project }) =>
    (!team || project.team === team) && (!phase || String(project.phase) === phase))
  return (
    <ListPage
      title="Projekte" data={entries} keyOf={item => item.project.id}
      actions={[{ label: 'Neues Projekt', icon: 'add', onPress: () => router.push('/project/new') }]}
      top={(
        <PlanningToolbar>
          <FilterChoice label="Nach Team filtern" options={[{ value: '', label: 'Alle Teams' }, ...data.teams.map(team => ({ value: team.id, label: team.name }))]}
            value={team} onChange={setTeam} />
          <FilterChoice label="Projektstatus" options={phases} value={phase} onChange={setPhase} />
          <View style={styles.search}>
            <MorningIcon name="search" color={morning.muted} size={16} />
            <TextInput aria-label="Projekte suchen" onChange={noteActivity} placeholder="Projekte suchen" placeholderTextColor={morning.muted}
              value={search} onChangeText={setSearch} autoCorrect={false} style={[type.body, field, styles.input]} />
          </View>
        </PlanningToolbar>
      )}
      empty={<Empty icon="projects" text={search.trim() || team || phase ? 'Keine Projekte gefunden.' : 'Noch keine Projekte.'} />}
      renderItem={({ item }) => <ProjectRow entry={item} locked={!!profile.sperren?.includes(`projekte/${item.project.id}/0`)} />}
    />
  )
}

const styles = StyleSheet.create({
  search: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm, maxWidth: '100%' },
  input: { ...geist(), color: colors.text, width: 154, flexShrink: 1, lineHeight: undefined },
  row: { paddingVertical: spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: morning.line, gap: spacing.sm },
  compact: { paddingVertical: spacing.md, gap: spacing.xs },
  hover: { backgroundColor: morning.sidebar },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  title: { ...geist('list'), flex: 1 },
  details: { gap: spacing.md },
  inset: { paddingLeft: 36 },
  metadata: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' },
  owner: { ...geist(525), marginRight: spacing.sm, flexShrink: 1 }
})
