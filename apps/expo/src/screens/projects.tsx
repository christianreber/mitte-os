import { router } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Field } from '@/components/form'
import { Empty, Row } from '@/components/list'
import { ListPage } from '@/components/page'
import { ProjectSymbol } from '@/components/project-symbol'
import { T } from '@/components/text'
import { useWorkspace } from '@/data/workspace'
import { phaseNames, projectDirectory } from '@/domain/projects'
import { spacing } from '@/theme/tokens'

export function ProjectsScreen() {
  const { data } = useWorkspace()
  const [search, setSearch] = useState('')
  return (
    <ListPage
      title="Projekte" data={projectDirectory(data, search)} keyOf={item => item.project.id}
      actions={[{ label: 'Neues Projekt', icon: 'add', onPress: () => router.push('/project/new') }]}
      top={<View style={styles.search}><Field label="Projekte suchen" value={search} onChangeText={setSearch} autoCorrect={false} /></View>}
      empty={<Empty icon="projects" text={search.trim() ? 'Keine Projekte gefunden.' : 'Noch keine Projekte.'} />}
      renderItem={({ item: { project, team, progress } }) => (
        <Row
          title={project.titel} href={`/project/${project.id}`} leading={<ProjectSymbol value={project.symbol} />}
          subtitle={[phaseNames[project.phase], team || 'Team noch offen', project.person || 'Verantwortung noch offen'].join(' · ')}
          trailing={progress && <T variant="small" muted accessibilityLabel={`${progress.done} von ${progress.total} Aufgaben erledigt`}>
            {Math.round(progress.done * 100 / progress.total)} %
          </T>}
        />
      )}
    />
  )
}

const styles = StyleSheet.create({ search: { padding: spacing.md } })
