import { router, type Href } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { Avatar, AvatarPair } from '@/components/avatar'
import { IconButton } from '@/components/button'
import { Empty, Row, Section } from '@/components/list'
import { ListPage, Page } from '@/components/page'
import { MorningIcon } from '@/components/morning-icon'
import { PhaseBadge, PlanningToolbar } from '@/components/planning'
import { ProjectSymbol } from '@/components/project-symbol'
import { ReportableHeader } from '@/components/report-button'
import { SearchField } from '@/components/search-field'
import { T } from '@/components/text'
import { useWorkspace } from '@/data/workspace'
import { directSlug } from '@/domain/conversations'
import { phaseNames } from '@/domain/projects'
import { canEditTeam } from '@/domain/teams'
import { morning, useMorning } from '@/theme/morning'
import { colors, spacing } from '@/theme/tokens'

import { MissingScreen } from './missing'

function teamSummary(members: number, projects: number) {
  return `${members} ${members === 1 ? 'Mitglied' : 'Mitglieder'} · ${projects} ${projects === 1 ? 'Projekt' : 'Projekte'}`
}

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
      top={<PlanningToolbar><SearchField label="Team oder Mitglied suchen" value={query} onChange={setQuery} /></PlanningToolbar>}
      empty={<Empty icon="teams" text={query.trim() ? 'Keine passenden Teams.' : 'Noch keine Teams.'} />}
      renderItem={({ item }) => {
        const members = item.mitglieder.length
        const count = counts.get(item.id) ?? 0
        return (
          <Row title={item.name} href={`/team/${item.id}`}
            subtitle={teamSummary(members, count)}
            leading={members > 1 ? <AvatarPair names={item.mitglieder} /> : <Avatar morning name={item.mitglieder[0] ?? item.name} />} />
        )
      }}
    />
  )
}

export function TeamDetailScreen({ id }: { id: string }) {
  const { data, profile } = useWorkspace()
  const { phone, target } = useMorning()
  const team = data.teams.find(item => item.id === id)
  if (!team) return <MissingScreen text="Dieses Team gibt es nicht mehr oder du kannst es nicht sehen." />
  const projects = data.projekte.filter(project => project.team === id)
  const editable = canEditTeam(team, profile)
  return (
    <Page title={team.name}
      actions={editable ? [{ label: 'Team bearbeiten', icon: 'edit', onPress: () => router.push(`/team/${id}/edit`) }] : []}>
      <ReportableHeader label="Teamoptionen" report={{ section: 'teams', id }}>
        <T variant="small" muted>{teamSummary(team.mitglieder.length, projects.length)}</T>
      </ReportableHeader>
      <Section title="Mitglieder">
        {team.mitglieder.map(name => {
          const member = data.konten.find(entry => entry.name === name && entry.status === 'aktiv')
          if (!member) return <T key={name} muted style={styles.note}>{name} · Inaktiv</T>
          const own = member.konto === profile.id
          return (
            <View key={name} style={styles.member}>
              <View style={styles.profile}>
                <Row title={own ? name + ' (du)' : name} subtitle={phone ? member.ort : undefined} href={`/members/${member.konto}`}
                  leading={<Avatar morning name={name} />}
                  trailing={
                    <View style={styles.city}>
                      {!phone && <T variant="small" muted style={styles.location} numberOfLines={1}>{member.ort}</T>}
                      <MorningIcon name="next" size={14} color={morning.muted} />
                    </View>
                  } />
              </View>
              <View style={[styles.message, { width: target }]}>
                {!own && <IconButton icon="messages" label={'Nachricht an ' + name} size={17}
                  onPress={() => router.push(`/messages/${encodeURIComponent(directSlug(name))}` as Href)} />}
              </View>
            </View>
          )
        })}
      </Section>
      <Section title="Projekte" action={editable ? { label: 'Neues Projekt', href: { pathname: '/project/new', params: { team: id } } } : undefined}>
        {!projects.length && <T muted style={styles.note}>Noch keine Projekte zugeordnet.</T>}
        {projects.map(project => (
          <Row key={project.id} href={`/project/${project.id}`} title={project.titel} leading={<ProjectSymbol value={project.symbol} size={26} />}
            subtitle={project.person} trailing={<PhaseBadge label={phaseNames[project.phase]} active={project.phase === 0} />} />
        ))}
      </Section>
    </Page>
  )
}
const styles = StyleSheet.create({
  note: { padding: spacing.md },
  member: { flexDirection: 'row' },
  // Continues the line below the row.
  message: { justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  profile: { flex: 1, minWidth: 0 },
  city: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  location: { width: 140 }
})
