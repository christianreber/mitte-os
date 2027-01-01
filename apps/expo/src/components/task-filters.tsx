import { statusNames } from '@/domain/tasks'
import type { Project } from '@/domain/types'

import { FilterChoice } from './filter-choice'

const statuses = Object.entries(statusNames).filter(([value]) => value !== 'abgelehnt').map(([value, label]) => ({ value, label }))
type FilterProps = { value: string; onChange: (value: string) => void }

export function TaskStatusFilter({ value, onChange }: FilterProps) {
  return <FilterChoice label="Aufgabenstatus" options={[{ value: '', label: 'Alle Status' }, ...statuses]} value={value} onChange={onChange} />
}

export function ReleaseFilter({ projects, value, onChange }: FilterProps & { projects: Project[] }) {
  const versions = projects.flatMap(project => (project.releases ?? []).map(release => ({
    value: release.id, label: projects.length > 1 ? project.titel + ' · ' + release.version : release.version
  })))
  if (!versions.length && !value) return null
  return (
    <FilterChoice label="Nach Release filtern" options={[
      { value: '', label: 'Alle Releases' }, { value: 'none', label: 'Ohne Release' }, ...versions
    ]} value={value} onChange={onChange} />
  )
}
