import { Icon } from './icon'
import { MorningIcon } from './morning-icon'
import type { IconName } from './icon-names'

const symbols: [string, string, IconName][] = [
  ['projekte', 'Ordner', 'projects'], ['maske', 'Oberfläche', 'interface'], ['code', 'Entwicklung', 'code'],
  ['produkt', 'Idee', 'idea'], ['forschung', 'Forschung', 'research'], ['vergleich', 'Diagramm', 'poll'],
  ['daten', 'Datenbank', 'database'], ['wolke', 'Cloud', 'cloud'], ['buch', 'Wissen', 'knowledge'],
  ['diskussion', 'Diskussion', 'discussions'], ['teams', 'Gemeinschaft', 'teams'], ['zugang', 'Sicherheit', 'security'],
  ['finanzen', 'Finanzen', 'finance'], ['ort', 'Ort', 'location'], ['post', 'Post', 'messages'], ['einstellungen', 'Einstellungen', 'settings']
]

export const projectSymbols = symbols.map(([value, label]) => ({ value, label }))
export function ProjectSymbol({ value, size = 18 }: { value?: string; size?: number }) {
  if (!value || value === 'projekte') return <MorningIcon name="project" size={size} />
  if (value === 'maske') return <MorningIcon name="sidebar" size={size} />
  if (value === 'teams') return <MorningIcon name="members" size={size} />
  return <Icon name={symbols.find(([key]) => key === value)?.[2] ?? 'projects'} size={size} />
}
