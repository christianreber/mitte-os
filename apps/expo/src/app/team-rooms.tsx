import { Icon } from '@/components/icon'
import { Row, Section } from '@/components/list'
import { Page } from '@/components/page'
import { useWorkspace } from '@/data/workspace'
import { MissingScreen } from '@/screens/missing'

export default function Teams() {
  const { data, profile } = useWorkspace()
  if (!profile.projektprobe) return <MissingScreen text="Projektprobe nicht aktiviert." />
  return (
    <Page title="Teams">
      <Section title="Teamräume">
        {data.teams.map(team => <Row key={team.id} title={team.name} leading={<Icon name="teams" />}
          subtitle={team.mitglieder.join(', ')} href={`/team-room/${team.id}`} />)}
      </Section>
    </Page>
  )
}
