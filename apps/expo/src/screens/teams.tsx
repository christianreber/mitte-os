import { router } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Avatar, AvatarPair } from '@/components/avatar'
import { Field } from '@/components/form'
import { Empty, Row, Section } from '@/components/list'
import { ListPage, Page } from '@/components/page'
import { ProjectSymbol } from '@/components/project-symbol'
import { ReportButton } from '@/components/report-button'
import { T } from '@/components/text'
import { useWorkspace } from '@/data/workspace'
import { phaseNames } from '@/domain/projects'
import { canEditTeam } from '@/domain/teams'
import { spacing } from '@/theme/tokens'

import { MissingScreen } from './missing'

export function TeamsScreen() {
  const { data } = useWorkspace()
  const [query, setQuery] = useState('')
  const teams = data.teams.filter(entry =>
    [entry.name, ...entry.mitglieder].some(value => value.toLocaleLowerCase('de').includes(query.trim().toLocaleLowerCase('de'))))
  const counts = new Map<string, number>()
  for (const project of data.projekte) counts.set(project.team, (counts.get(project.team) ?? 0) + 1)

  return (
    <ListPage
      title="Teams" large data={teams} keyOf={team => team.id}
      actions={[{ icon: 'add', label: 'Neues Team', onPress: () => router.push('/team/new') }]}
      top={<View style={styles.search}><Field label="Team oder Mitglied suchen" value={query} onChangeText={setQuery} autoCorrect={false} /></View>}
      empty={<Empty icon="teams" text={query.trim() ? 'Keine passenden Teams.' : 'Noch keine Teams.'} />}
      renderItem={({ item }) => {
        const members = item.mitglieder.length
        const count = counts.get(item.id) ?? 0
        return (
          <Row title={item.name} href={`/team/${item.id}`}
            subtitle={`${members} ${members === 1 ? 'Mitglied' : 'Mitglieder'} · ${count} ${count === 1 ? 'Projekt' : 'Projekte'}`}
            leading={members > 1 ? <AvatarPair names={item.mitglieder} /> : <Avatar name={item.mitglieder[0] ?? item.name} />} />
        )
      }}
    />
  )
}

export function TeamDetailScreen({ id }: { id: string }) {
  const { data, profile } = useWorkspace()
  const team = data.teams.find(item => item.id === id)
  if (!team) return <MissingScreen text="Dieses Team gibt es nicht mehr oder du kannst es nicht sehen." />
  const projects = data.projekte.filter(project => project.team === id)
  const editable = canEditTeam(team, profile)
  return (
    <Page title={team.name}
      actions={editable ? [{ label: 'Team bearbeiten', icon: 'settings', onPress: () => router.push(`/team/${id}/edit`) }] : []}>
      <Section title="Mitglieder">
        {team.mitglieder.map(name => {
          const member = data.konten.find(entry => entry.name === name && entry.status === 'aktiv')
          return member
            ? <Row key={name} title={name} subtitle={member.ort} leading={<Avatar name={name} />} href={`/members/${member.konto}`} />
            : <T key={name} muted style={styles.search}>{name} · Inaktiv</T>
        })}
      </Section>
      <Section title="Projekte" action={editable ? { label: 'Neues Projekt', href: { pathname: '/project/new', params: { team: id } } } : undefined}>
        {!projects.length && <T muted style={styles.search}>Noch keine Projekte zugeordnet.</T>}
        {projects.map(project => (
          <Row key={project.id} href={`/project/${project.id}`} title={project.titel} leading={<ProjectSymbol value={project.symbol} />}
            subtitle={[phaseNames[project.phase], project.person].filter(Boolean).join(' · ')} />
        ))}
      </Section>
      <ReportButton section="teams" id={id} />
    </Page>
  )
}
const styles = StyleSheet.create({ search: { padding: spacing.md } })
