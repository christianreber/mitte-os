import { Page } from '@/components/page'
import { ProjectNavigation } from '@/components/project-tree'
import { useWorkspace } from '@/data/workspace'
import { MissingScreen } from '@/screens/missing'

export default function Projects() {
  const { profile } = useWorkspace()
  return profile.projektprobe ? <Page title="Projekte"><ProjectNavigation /></Page> : <MissingScreen text="Projektprobe nicht aktiviert." />
}
